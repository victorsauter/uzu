using System.ComponentModel.DataAnnotations;
using System.Security.Claims;
using Uzu.Api.Common;
using Uzu.Api.Features.Notifications;
using Uzu.Api.Infrastructure.Persistence;
using Microsoft.AspNetCore.Http.HttpResults;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Features.Souvenirs;

/// <summary>
/// Comments on souvenirs (V2 spec §4.7, ADR 0051). A comment follows the visibility of its souvenir (404
/// <c>souvenir.not_found</c> when the caller cannot read it) and is read through
/// <see cref="SouvenirQueries.VisibleComments"/>: removed comments and those of hidden or suspended people are absent.
/// </summary>
public static class CommentEndpoints
{
    public const int DefaultListLimit = 50;
    public const int MaxListLimit = 100;

    public static IEndpointRouteBuilder MapCommentEndpoints(this IEndpointRouteBuilder routes)
    {
        var group = routes.MapGroup("/souvenirs/{id:guid}/comments").WithTags("Souvenirs");

        group.MapGet("", ListComments)
            .WithName("listSouvenirComments")
            .WithSummary("The comments of a souvenir you can read: the most recent are loaded first and returned oldest first (opaque cursor: send 'next' back as 'before' for the older ones).")
            .ProducesProblem(StatusCodes.Status400BadRequest)
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapPost("", CreateComment)
            .WithName("createComment")
            .WithSummary("Comment a souvenir you can read: 1 to 500 characters. The author is told, unless it is you.")
            .ProducesValidationProblem()
            .ProducesProblem(StatusCodes.Status404NotFound);

        group.MapDelete("/{commentId:guid}", DeleteComment)
            .WithName("deleteComment")
            .WithSummary("Delete a comment: its author or the souvenir's author, at once and for good.")
            .ProducesProblem(StatusCodes.Status403Forbidden)
            .ProducesProblem(StatusCodes.Status404NotFound);

        return routes;
    }

    /// <summary>One page, keyed on (<c>createdAt</c>, <c>id</c>): the newest first, then reversed into reading order.</summary>
    private static async Task<Results<Ok<CommentPageResponse>, ProblemHttpResult>> ListComments(
        Guid id,
        ClaimsPrincipal principal,
        UzuDbContext db,
        CancellationToken cancellationToken,
        string? before = null,
        [Range(1, MaxListLimit)] int limit = DefaultListLimit)
    {
        var viewerId = principal.GetUserId();
        if (!await SouvenirQueries.CanReadAsync(db, id, viewerId, cancellationToken))
        {
            return SouvenirEndpoints.SouvenirNotFound();
        }

        var list = ListName(id);
        var comments = SouvenirQueries.VisibleComments(db, viewerId).Where(c => c.SouvenirId == id);
        if (before is not null)
        {
            if (!PageCursor.TryDecode(before, list, out var cursor))
            {
                return PageCursor.Invalid();
            }

            comments = comments.Where(c => EF.Functions.LessThan(
                ValueTuple.Create(c.CreatedAt, c.Id), ValueTuple.Create(cursor.At, cursor.Id)));
        }

        var page = await comments.AsNoTracking()
            .Include(c => c.Author)
            .OrderByDescending(c => c.CreatedAt).ThenByDescending(c => c.Id)
            .Take(limit + 1)
            .ToListAsync(cancellationToken);
        var newest = page.Take(limit).ToList();
        var next = page.Count > limit ? PageCursor.Encode(list, new CursorPosition(newest[^1].CreatedAt, newest[^1].Id)) : null;
        newest.Reverse();
        return TypedResults.Ok(new CommentPageResponse(newest.Select(c => CommentResponse.From(c, viewerId)).ToList(), next));
    }

    private static async Task<Results<Created<CommentResponse>, ProblemHttpResult>> CreateComment(
        Guid id,
        CreateCommentRequest request,
        ClaimsPrincipal principal,
        UzuDbContext db,
        NotificationQueue notifications,
        CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        Comment comment;
        Guid souvenirAuthorId;
        await using (var transaction = await db.Database.BeginTransactionAsync(cancellationToken))
        {
            var target = await SouvenirSocial.LockAsync(db, userId, id, cancellationToken);
            if (target.Problem is not null)
            {
                return target.Problem;
            }

            souvenirAuthorId = target.SouvenirAuthorId;
            comment = new Comment { SouvenirId = id, AuthorId = userId, Author = target.User, Text = request.Text.Trim() };
            db.Comments.Add(comment);
            await db.SaveChangesAsync(cancellationToken);
            await transaction.CommitAsync(cancellationToken);
        }

        SouvenirSocial.NotifyComment(notifications, id, userId, souvenirAuthorId, comment.Text);
        return TypedResults.Created($"/api/v1/souvenirs/{id}/comments", CommentResponse.From(comment, userId));
    }

    /// <summary>
    /// The comment's author or the souvenir's author (403 <c>comment.forbidden</c> for anyone else). A souvenir the caller
    /// cannot read is 404 first; a comment that is missing, removed, or by someone hidden or suspended is 404
    /// <c>comment.not_found</c>. Deleting erases the comment (spec §4.3: content deleted by its author is erased at once).
    /// </summary>
    private static async Task<Results<NoContent, ProblemHttpResult>> DeleteComment(
        Guid id, Guid commentId, ClaimsPrincipal principal, UzuDbContext db, CancellationToken cancellationToken)
    {
        var userId = principal.GetUserId();
        var souvenirAuthorId = await SouvenirQueries.VisibleTo(db, userId)
            .Where(s => s.Id == id)
            .Select(s => (Guid?)s.AuthorId)
            .SingleOrDefaultAsync(cancellationToken);
        if (souvenirAuthorId is null)
        {
            return SouvenirEndpoints.SouvenirNotFound();
        }

        var found = await SouvenirQueries.VisibleComments(db, userId)
            .Where(c => c.Id == commentId && c.SouvenirId == id)
            .Select(c => new { c.AuthorId })
            .SingleOrDefaultAsync(cancellationToken);
        if (found is null)
        {
            return Problems.NotFound(ErrorCodes.CommentNotFound, "The comment does not exist.");
        }

        if (found.AuthorId != userId && souvenirAuthorId != userId)
        {
            return Problems.Forbidden(ErrorCodes.CommentForbidden, "Only the author of this comment or of the souvenir can delete it.");
        }

        await db.Comments.Where(c => c.Id == commentId).ExecuteDeleteAsync(cancellationToken);
        return TypedResults.NoContent();
    }

    /// <summary>The cursor of one souvenir's comments: refused on another souvenir's, like on another list.</summary>
    private static string ListName(Guid souvenirId) => $"comments:{souvenirId:N}";
}
