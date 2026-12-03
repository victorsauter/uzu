using System.Net;
using Uzu.Api.Features.Care;
using Uzu.Api.Tests.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Uzu.Api.Tests.Care;

/// <summary>
/// Weekly care requests (V2 spec §4.11, ADR 0053): the next occurrence created at the start of the previous one like a
/// walk series (same local time across daylight-saving changes, same carer, never two upcoming), until the last date or
/// the stop; stopping a series.
/// </summary>
public sealed class CareSeriesTests(ApiFixture fixture) : CareTestBase(fixture)
{
    /// <summary>A weekly request of <paramref name="owner"/>, last date <paramref name="repeatUntil"/>, accepted for <paramref name="carer"/>.</summary>
    private async Task<CareRequestResponse> WeeklyConfirmedAsync(Owner owner, Person carer, DateTimeOffset? repeatUntil = null)
    {
        var request = await CreateRequestOkAsync(owner.Client, RequestBody([owner.Dog.Id], ("repeatWeekly", true), ("repeatUntil", repeatUntil)));
        var application = await ApplyOkAsync(carer.Client, request.Id);
        Assert.Equal(HttpStatusCode.OK, (await AcceptApplicationAsync(owner.Client, request.Id, application.Id)).StatusCode);
        return request;
    }

    [Fact]
    public async Task Next_occurrence_like_walk_series()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var request = await WeeklyConfirmedAsync(alice, bob, repeatUntil: WalkStart.AddDays(14));

        // Nothing before the first care starts.
        Assert.Equal(0, await RunCareJobAsync(WalkStart.AddSeconds(-1), (job, ct) => job.CreateNextOccurrencesAsync(ct)));

        // At its start, two runs at once (two instances) create one occurrence, 7 days later, same hours, same carer.
        var runs = await Task.WhenAll(
            RunCareJobAsync(WalkStart.AddMinutes(5), (job, ct) => job.CreateNextOccurrencesAsync(ct)),
            RunCareJobAsync(WalkStart.AddMinutes(5), (job, ct) => job.CreateNextOccurrencesAsync(ct)));
        Assert.Equal(1, runs.Sum());
        var cares = await CaresOfAsync(request.Id);
        Assert.Equal(2, cares.Count);
        var second = cares[1];
        Assert.Equal((WalkStart.AddDays(7), WalkEnd.AddDays(7), (Guid?)bob.Id, CareStatus.Scheduled), (second.StartsAt, second.EndsAt, second.CarerId, second.Status));

        // Never two upcoming occurrences: run again, nothing.
        Assert.Equal(0, await RunCareJobAsync(WalkStart.AddHours(1), (job, ct) => job.CreateNextOccurrencesAsync(ct)));

        // The first care ends: completed, the request stays confirmed since the series goes on.
        await RunCareJobAsync(WalkEnd);
        Assert.Equal(CareStatus.Completed, (await CaresOfAsync(request.Id))[0].Status);
        Assert.Equal(CareRequestStatus.Confirmed, await RequestStatusAsync(request.Id));

        // Cancelling one occurrence does not stop the series: the next one comes at the cancelled one's start.
        Assert.Equal(HttpStatusCode.OK, (await CancelCareAsync(bob.Client, second.Id)).StatusCode);
        Assert.Equal(CareRequestStatus.Confirmed, await RequestStatusAsync(request.Id));
        Assert.Equal(0, await RunCareJobAsync(second.StartsAt.AddSeconds(-1), (job, ct) => job.CreateNextOccurrencesAsync(ct)));
        Assert.Equal(1, await RunCareJobAsync(second.StartsAt.AddMinutes(1), (job, ct) => job.CreateNextOccurrencesAsync(ct)));
        var third = (await CaresOfAsync(request.Id))[2];
        Assert.Equal((WalkStart.AddDays(14), (Guid?)bob.Id), (third.StartsAt, third.CarerId));

        // The last date is reached: no fourth occurrence; once the last care is completed, so is the request.
        Assert.Equal(0, await RunCareJobAsync(third.StartsAt.AddMinutes(1), (job, ct) => job.CreateNextOccurrencesAsync(ct)));
        await RunCareJobAsync(third.EndsAt);
        Assert.Equal(3, (await CaresOfAsync(request.Id)).Count);
        Assert.Equal(CareRequestStatus.Completed, await RequestStatusAsync(request.Id));

        // The carer sees every occurrence in their cares (all still ahead of the real clock), with its status.
        Assert.Equal(3, (await MyCaresAsync(bob.Client, "Carer", "Upcoming")).Count);
    }

    [Theory]
    // Clocks go forward on the last Sunday of March: 10:00 to 12:00 in Paris on the Saturday before stays 10:00 to 12:00,
    // from 09:00 to 08:00 UTC.
    [InlineData(3, 9, 8)]
    // Clocks go back on the last Sunday of October: from 08:00 to 09:00 UTC.
    [InlineData(10, 8, 9)]
    public async Task Next_occurrence_keeps_local_time_across_daylight_saving_changes(int month, int startHourUtc, int expectedHourUtc)
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var request = await WeeklyConfirmedAsync(alice, bob);

        // The API only takes starts within 6 months: the care is moved to the clock change in the database.
        var saturday = NextLastSunday(month).AddDays(-1);
        var startsAt = new DateTimeOffset(saturday.AddHours(startHourUtc), TimeSpan.Zero);
        await MoveCareAsync((await CareOfAsync(request.Id)).Id, startsAt, startsAt.AddHours(2));

        Assert.Equal(1, await RunCareJobAsync(startsAt.AddMinutes(5), (job, ct) => job.CreateNextOccurrencesAsync(ct)));

        var next = (await CaresOfAsync(request.Id))[^1];
        var expected = new DateTimeOffset(saturday.AddDays(7).AddHours(expectedHourUtc), TimeSpan.Zero);
        Assert.Equal((expected, expected.AddHours(2)), (next.StartsAt, next.EndsAt));
    }

    [Fact]
    public void Next_occurrence_rules()
    {
        var start = new DateTimeOffset(2027, 6, 1, 8, 0, 0, TimeSpan.Zero);
        var end = start.AddHours(2);
        var now = start.AddMinutes(1);

        Assert.Equal((start.AddDays(7), end.AddDays(7)), CareSeries.NextOccurrence(true, null, null, start, end, true, now));
        Assert.Equal((start.AddDays(7), end.AddDays(7)), CareSeries.NextOccurrence(true, null, start.AddDays(7), start, end, true, now));
        Assert.Null(CareSeries.NextOccurrence(true, null, start.AddDays(7).AddSeconds(-1), start, end, true, now));
        Assert.Null(CareSeries.NextOccurrence(false, null, null, start, end, true, now));
        Assert.Null(CareSeries.NextOccurrence(true, now, null, start, end, true, now));
        Assert.Null(CareSeries.NextOccurrence(true, null, null, start, end, carerActive: false, now));

        // After a long downtime, the missed occurrences are skipped, like walk series.
        Assert.Equal((start.AddDays(21), end.AddDays(21)), CareSeries.NextOccurrence(true, null, null, start, end, true, start.AddDays(15)));

        // A care with nights keeps its local end time too (Friday 18:00 to Sunday 18:00 in Paris, across the March change).
        var friday = new DateTimeOffset(2027, 3, 19, 17, 0, 0, TimeSpan.Zero);
        var overnight = CareSeries.NextOccurrence(true, null, null, friday, friday.AddDays(2), true, friday.AddMinutes(1));
        Assert.Equal((friday.AddDays(7), new DateTimeOffset(2027, 3, 28, 16, 0, 0, TimeSpan.Zero)), overnight);
    }

    [Fact]
    public async Task Stop_series_rules()
    {
        var alice = await OwnerAsync("Alice");
        var bob = await PersonAsync("Bob");
        var stranger = await PersonAsync("Sam");
        var colette = await PersonAsync("Colette");
        await ShareDogAsync(alice.Client, alice.Dog.Id, colette);

        // A request that does not repeat has no series.
        var (single, _) = await ConfirmedRequestAsync(alice, bob);
        await AssertProblemAsync(await StopSeriesAsync(alice.Client, single.Id), HttpStatusCode.Conflict, "care.not_in_series");

        // The carer stops it; someone else who sees the published request cannot; a second stop has no series left.
        var weekly = await WeeklyConfirmedAsync(alice, bob);
        await AssertProblemAsync(await StopSeriesAsync(stranger.Client, weekly.Id), HttpStatusCode.Forbidden, "care.forbidden");
        var stopped = await OkAsync<CareRequestResponse>(await StopSeriesAsync(bob.Client, weekly.Id));
        Assert.True(stopped.SeriesStopped);
        Assert.NotNull(await WithDbAsync(db => db.CareRequests.Where(r => r.Id == weekly.Id).Select(r => r.SeriesStoppedAt).SingleAsync(Ct)));
        await AssertProblemAsync(await StopSeriesAsync(alice.Client, weekly.Id), HttpStatusCode.Conflict, "care.not_in_series");
        await AssertProblemAsync(await StopSeriesAsync(alice.Client, Guid.NewGuid()), HttpStatusCode.NotFound, "care.not_found");

        // Stopped: the upcoming care stays, no next one is created, and the request is completed after it.
        Assert.Equal(0, await RunCareJobAsync(WalkStart.AddMinutes(5), (job, ct) => job.CreateNextOccurrencesAsync(ct)));
        await RunCareJobAsync(WalkEnd);
        Assert.Equal(CareStatus.Completed, (await CareOfAsync(weekly.Id)).Status);
        Assert.Equal(CareRequestStatus.Completed, await RequestStatusAsync(weekly.Id));

        // A co-owner of the dog can stop a series, and the creator an open one.
        var other = await WeeklyConfirmedAsync(alice, bob);
        Assert.True((await OkAsync<CareRequestResponse>(await StopSeriesAsync(colette.Client, other.Id))).SeriesStopped);
        var open = await CreateRequestOkAsync(alice.Client, RequestBody([alice.Dog.Id], ("repeatWeekly", true)));
        Assert.True((await OkAsync<CareRequestResponse>(await StopSeriesAsync(alice.Client, open.Id))).SeriesStopped);
        Assert.Equal(CareRequestStatus.Open, await RequestStatusAsync(open.Id));

        // Stopped between two occurrences (the upcoming one cancelled), the request has nothing left: cancelled.
        var between = await WeeklyConfirmedAsync(alice, bob);
        Assert.Equal(HttpStatusCode.OK, (await CancelCareAsync(alice.Client, (await CareOfAsync(between.Id)).Id)).StatusCode);
        Assert.Equal(CareRequestStatus.Confirmed, await RequestStatusAsync(between.Id));
        Assert.Equal(CareRequestStatus.Cancelled, (await OkAsync<CareRequestResponse>(await StopSeriesAsync(alice.Client, between.Id))).Status);
    }

    /// <summary>The next last Sunday of <paramref name="month"/> (a clock change in Europe) after tomorrow.</summary>
    private static DateTime NextLastSunday(int month)
    {
        var now = DateTime.UtcNow;
        for (var year = now.Year; ; year++)
        {
            var day = new DateTime(year, month, 1).AddMonths(1).AddDays(-1);
            while (day.DayOfWeek != DayOfWeek.Sunday)
            {
                day = day.AddDays(-1);
            }

            if (day > now.AddDays(2))
            {
                return day;
            }
        }
    }
}
