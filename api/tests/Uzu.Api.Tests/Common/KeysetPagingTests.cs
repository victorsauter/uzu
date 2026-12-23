using Uzu.Api.Common;

namespace Uzu.Api.Tests.Common;

/// <summary>The cut of a keyset page, without a database; the translated queries are covered by <see cref="PaginationTests"/>.</summary>
public sealed class KeysetPagingTests
{
    private const string List = "rows";
    private const int Limit = 3;

    private static readonly DateTimeOffset Newest = new(2026, 7, 1, 12, 0, 0, TimeSpan.Zero);

    [Theory]
    [InlineData(0)]
    [InlineData(2)]
    [InlineData(Limit)]
    public void A_fetch_that_fits_in_the_page_is_kept_whole_and_has_no_next_page(int count)
    {
        var fetched = Rows(count);

        var (items, next) = Cut(fetched);

        Assert.Equal(fetched, items);
        Assert.Null(next);
    }

    [Fact]
    public void The_extra_row_is_dropped_and_the_cursor_is_the_last_row_kept()
    {
        var fetched = Rows(Limit + 1);

        var (items, next) = Cut(fetched);

        Assert.Equal(fetched[..Limit], items);
        Assert.NotNull(next);
        Assert.True(PageCursor.TryDecode(next, List, out var position));
        Assert.Equal(new CursorPosition(items[^1].At, items[^1].Id), position);
    }

    [Fact]
    public void A_list_may_encode_its_own_cursor()
    {
        var (items, next) = KeysetPaging.Cut(Rows(Limit + 1), Limit, r => PageCursor.Encode(List, new CursorPosition(r.At, r.Id), 5));

        Assert.Equal(Limit, items.Count);
        Assert.NotNull(next);
        Assert.True(PageCursor.TryDecode(next, List, out var position, out var rank));
        Assert.Equal(new CursorPosition(items[^1].At, items[^1].Id), position);
        Assert.Equal(5, rank);
    }

    [Fact]
    public void The_first_page_reads_one_extra_row_newest_first()
    {
        var rows = Rows(Limit + 2);

        var page = Enumerable.Reverse(rows).AsQueryable().Before(null, List, Limit, r => r.At, r => r.Id);

        Assert.NotNull(page);
        Assert.Equal(rows[..(Limit + 1)], page);
    }

    [Theory]
    [InlineData("not a cursor")]
    [InlineData(null)]
    public void A_malformed_cursor_or_one_of_another_list_gives_no_query(string? malformed)
    {
        var before = malformed ?? PageCursor.Encode("other", new CursorPosition(Newest, Guid.NewGuid()));

        Assert.Null(Rows(1).AsQueryable().Before(before, List, Limit, r => r.At, r => r.Id));
    }

    private static (List<Row> Items, string? Next) Cut(List<Row> fetched) =>
        KeysetPaging.Cut(fetched, Limit, List, r => new CursorPosition(r.At, r.Id));

    /// <summary>Rows from the newest to the oldest.</summary>
    private static List<Row> Rows(int count) =>
        [.. Enumerable.Range(0, count).Select(i => new Row(Newest.AddMinutes(-i), Guid.NewGuid()))];

    private sealed record Row(DateTimeOffset At, Guid Id);
}
