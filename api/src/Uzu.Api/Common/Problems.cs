using Microsoft.AspNetCore.Http.HttpResults;

namespace Uzu.Api.Common;

/// <summary>
/// Factory for RFC 9457 problem responses with a stable <c>code</c> extension.
/// Handlers return these instead of building <see cref="ProblemHttpResult"/> by hand.
/// Titles are developer-facing English; the mobile app translates by <c>code</c>.
/// </summary>
public static class Problems
{
    public static ProblemHttpResult Create(int status, string code, string title, string? detail = null) =>
        TypedResults.Problem(
            statusCode: status,
            title: title,
            detail: detail,
            extensions: new Dictionary<string, object?> { ["code"] = code });

    public static ProblemHttpResult NotFound(string code, string title) =>
        Create(StatusCodes.Status404NotFound, code, title);

    public static ProblemHttpResult Forbidden(string code, string title) =>
        Create(StatusCodes.Status403Forbidden, code, title);

    public static ProblemHttpResult Unauthorized(string code, string title) =>
        Create(StatusCodes.Status401Unauthorized, code, title);

    /// <summary>A business rule forbids the request in the current state, e.g. <c>walk.full</c>.</summary>
    public static ProblemHttpResult Conflict(string code, string title) =>
        Create(StatusCodes.Status409Conflict, code, title);

    public static ProblemHttpResult BadRequest(string code, string title, string? detail = null) =>
        Create(StatusCodes.Status400BadRequest, code, title, detail);

    public static ProblemHttpResult AccountSuspended() =>
        Forbidden(ErrorCodes.AccountSuspended, "The account is suspended.");

    /// <summary>An unknown or deleted account, or one hidden from the caller: nothing tells them apart.</summary>
    public static ProblemHttpResult UserNotFound() => NotFound(ErrorCodes.UserNotFound, "The user does not exist.");

    /// <summary>An unknown dog, or one all of whose humans are hidden from the caller.</summary>
    public static ProblemHttpResult DogNotFound() => NotFound(ErrorCodes.DogNotFound, "The dog does not exist.");

    public static ProblemHttpResult WalkNotFound() => NotFound(ErrorCodes.WalkNotFound, "The walk does not exist.");

    /// <summary>An unknown or erased photo, or one the caller may not act on.</summary>
    public static ProblemHttpResult PhotoNotFound() => NotFound(ErrorCodes.PhotoNotFound, "The photo does not exist.");

    /// <summary>An unknown souvenir, or one the caller cannot see.</summary>
    public static ProblemHttpResult SouvenirNotFound() => NotFound(ErrorCodes.SouvenirNotFound, "The souvenir does not exist.");

    /// <summary>An unknown care, or one the caller cannot see. A care request has the same code with its own title (<c>CareRules.NotFound</c>).</summary>
    public static ProblemHttpResult CareNotFound() => NotFound(ErrorCodes.CareNotFound, "The care does not exist.");

    /// <summary>A 400 <c>validation.failed</c> problem listing the faulty fields (camelCase keys).</summary>
    public static ProblemHttpResult Validation(string field, string message) =>
        Validation(new Dictionary<string, string[]> { [field] = [message] });

    /// <summary>A 400 <c>validation.failed</c> problem listing several faulty fields (camelCase keys).</summary>
    public static ProblemHttpResult Validation(IDictionary<string, string[]> errors) =>
        TypedResults.Problem(new HttpValidationProblemDetails(errors)
        {
            Status = StatusCodes.Status400BadRequest,
            Title = "One or more validation errors occurred.",
            Extensions = { ["code"] = ErrorCodes.ValidationFailed },
        });
}
