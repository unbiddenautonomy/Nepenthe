"""The scores, against numbers worked out by hand, from a paper, or by another library."""
from datetime import date

import numpy as np
import pytest

from job import correct, grade, monthly, table
from job.places import PLACES
from job.table import RAINY


def world(runs_from=date(2025, 6, 1), runs_to=date(2025, 12, 31), seed=4) -> table.Table:
    dice, t = np.random.default_rng(seed), table.empty(runs_from, runs_to)
    t.truth[:], t.analysis[:] = 20 + dice.normal(0, 3, t.truth.shape), 20 + dice.normal(0, 3, t.truth.shape)
    happened = correct.at_target(t, t.truth)
    for name, spread in (("same", 3), ("physics", 1.6), ("ai", 1.3), ("line", 1.05), ("running", 1), ("ours", 0.9), ("half", 0)):
        getattr(t, name)[:] = happened + dice.normal(0, spread, t.ai.shape) if spread else 0.9 * 1.2816
    for i in range(5):
        t.rivals[..., i] = happened + dice.normal(0, 1.4 + i / 10, t.ai.shape)
    for i, spread in enumerate((0.97, 0.84, 0.86, 0.8)):
        t.larger[..., i] = happened + dice.normal(0, spread, t.ai.shape)
    t.team_half[:] = 0.8 * 1.2816
    t.wet[:] = np.where(RAINY[:, None], dice.random(t.wet.shape) < 0.4, np.nan)
    wet = np.nan_to_num(correct.at_target(t, t.wet))
    for name in ("rain_same", "usual", "chance", "rain_ours", "rain_trees"):
        getattr(t, name)[:] = np.clip(0.5 * wet + dice.random(wet.shape) * 0.5, 0, 1)
    t.physics_mm[:], t.ai_mm[:] = dice.exponential(1, wet.shape), 3 * wet * dice.random(wet.shape)
    return t


def test_the_numbers_drawn_are_those_of_the_page():
    """From the usual JavaScript of mulberry32, with seed 1 and 557 days."""
    assert grade.draws(1, 8, 557).tolist() == [349, 1, 293, 546, 539, 156, 341, 401]


# --- Gaps ---------------------------------------------------------------------------------------------------------------
GAP = np.sin(np.arange(60) * 1.7) + np.cos(np.arange(60) * 0.4) + 0.25


@pytest.mark.parametrize("ahead, chance", [(1, 0.1032170), (2, 0.2304217), (3, 0.2053799)])
def test_diebold_and_mariano_as_another_library_has_it(ahead, chance):
    """From the package dieboldmariano 1.1.0, which holds the papers' formula."""
    assert grade.diebold_mariano(GAP, ahead - 1, fade=False) == pytest.approx(chance, abs=1e-6)


def test_a_drifting_gap_with_no_average_is_rarely_called_real():
    dice, calls, papers = np.random.default_rng(0), 0, 0
    for _ in range(300):
        gap = dice.normal(size=560)
        for n in range(1, 560):
            gap[n] += 0.8 * gap[n - 1]
        calls, papers = calls + (grade.diebold_mariano(gap) < 0.05), papers + (grade.diebold_mariano(gap, 0) < 0.05)
    assert calls / 300 < 0.12 and papers / 300 > 0.4


def test_false_finds_as_in_the_paper():
    """The fifteen tests in section 3.2 of Benjamini and Hochberg, of which four are believed at 5%."""
    chances = np.array([0.0001, 0.0004, 0.0019, 0.0095, 0.0201, 0.0278, 0.0298, 0.0344, 0.0459, 0.3240, 0.4262, 0.5719, 0.6528, 0.7590, 1.0])
    mixed = np.random.default_rng(1).permutation(15)
    assert grade.found(chances, 0.05).tolist() == [True] * 4 + [False] * 11
    assert np.array_equal(grade.found(chances[mixed], 0.05), mixed < 4)
    assert not grade.found(np.ones(5)).any()


def test_an_interval_holds_the_truth_as_often_as_it_says():
    dice, held = np.random.default_rng(2), 0
    for _ in range(60):
        gap = dice.normal(0.3, 1, 400)
        low, high = grade.intervals(gap[:, None], np.ones(400))
        held += low[0] <= 0.3 <= high[0]
    assert 51 <= held <= 60


def test_a_steady_gap_has_no_width_and_few_days_have_no_interval():
    count = np.full(100, 30)
    low, high = grade.intervals(0.25 * count[:, None], count)
    assert low[0] == pytest.approx(0.25) and high[0] == pytest.approx(0.25)
    assert grade.intervals(np.ones((59, 1)), np.ones(59)) is None
    assert grade.intervals(np.ones((90, 1)), np.r_[np.ones(59), np.zeros(31)]) is None


def test_forecasters_that_cannot_be_told_apart_share_a_place():
    averages = np.array([3.0, 1.0, 1.1, 2.0])
    gap = averages[:, None] - averages
    assert grade.ranks(averages, gap - 0.2, gap + 0.2) == [4, 1, 1, 3]
    assert grade.ranks(averages, gap - 0.01, gap + 0.01) == [4, 1, 2, 3]


# --- The league ---------------------------------------------------------------------------------------------------------
def test_the_averages_are_those_of_the_days_that_all_have():
    t = world()
    t.line[3, 10, 0, 0] = np.nan                       # one forecaster is missing here, so nobody is scored
    t.truth[5, 40] = np.nan                            # nobody knows this day
    got = grade.league(t)["temperature"]["replayed"]["airport"]
    keep = np.ones((len(PLACES), t.runs, 2), dtype=bool)
    keep[3, 10, 0], keep[5, 39] = False, False
    assert got["n"][0] == keep.sum() and got["days"][0] == t.runs
    for name in ("same", "physics", "ai", "line", "running", "ours"):
        i = got["forecasters"].index(name)
        misses = [abs(getattr(t, name)[n, r, 0, s] - t.truth[n, r + 1, s]) for n, r, s in np.argwhere(keep)]
        assert got["average"][0][i] == pytest.approx(np.mean(misses), abs=6e-5)
    of_city = [abs(t.ai[7, r, 4, s] - t.truth[7, r + 5, s]) for r in range(t.runs) for s in range(2)]
    assert got["cities"]["n"][0][3] == 2 * t.runs - 1 and got["cities"]["n"][0][5] == 2 * t.runs - 2 and got["cities"]["n"][4][7] == 2 * t.runs
    assert got["cities"]["average"][2][4][7] == pytest.approx(np.mean(of_city), abs=6e-4)
    assert got["rank"][0][:3] == [15, 11, 8] and got["rank"][0][-1] == 1 and [a for a in got["gaps"][0] if a[:2] == ["ai", "team"]][0][3] > 0
    assert set(got["cities"]["better"]["ai-team"][0]) == {2} and set(got["cities"]["better"]["weather"][0]) == {0, 1}
    # Of the gaps, those to the best one are all there, and so are those between neighbours.
    order, there = [got["forecasters"][i] for i in np.argsort(got["average"][0])], {frozenset(g[:2]) for g in got["gaps"][0]}
    assert {frozenset(p) for p in [*((order[0], x) for x in order[1:]), *zip(order, order[1:]), *grade.CITY_PAIRS]} == there


def test_live_and_replayed_runs_are_never_added_together():
    t = world()
    before = grade.league(t)
    assert before["temperature"]["live"]["airport"]["average"] == [None] * 5 and before["rain"]["live"]["rank"] == [None] * 5
    t.live[-30:] = True
    t.ours[:, -30:] += 50
    after = grade.league(t)
    assert after["temperature"]["live"]["airport"]["days"][0] == 30 and after["temperature"]["live"]["airport"]["average"][0][grade.TEMPERATURE.index("ours")] > 45
    assert after["temperature"]["live"]["airport"]["gaps"][0] is None      # thirty days are too few for an interval
    assert after["temperature"]["replayed"]["airport"]["average"][0][grade.TEMPERATURE.index("ours")] < 1 and after["temperature"]["replayed"]["airport"]["days"][0] == t.runs - 30


def test_nothing_from_the_learning_months_is_scored():
    t = world(date(2025, 4, 1), date(2025, 9, 1))
    assert grade.league(t)["temperature"]["replayed"]["airport"]["days"][0] == (date(2025, 9, 1) - date(2025, 6, 1)).days + 1


def test_rain_is_scored_only_where_it_is_graded_and_models_say_yes_or_no():
    t = world()
    got = grade.league(t)["rain"]["replayed"]
    assert got["n"][0] == RAINY.sum() * t.runs and got["cities"]["average"][0][0][int(np.flatnonzero(~RAINY)[0])] is None
    wet = correct.at_target(t, t.wet)[RAINY][:, :, 0]
    assert got["average"][0][2] == pytest.approx(np.mean((wet - (t.physics_mm[RAINY][:, :, 0] >= 1)) ** 2), abs=6e-6)
    assert got["average"][0][4] == pytest.approx(np.mean((wet - t.chance[RAINY][:, :, 0]) ** 2), abs=6e-6)


def test_the_history_has_no_same_and_it_is_worked_out():
    t = world()
    t.same[:], t.rain_same[:] = np.nan, np.nan
    temperature, rain = grade.said(t)
    assert (temperature[0][0, 20, :, 0] == t.truth[0, 20, 0]).all() and (temperature[0][0, 20, :, 1] == t.truth[0, 19, 1]).all()
    wet = int(np.flatnonzero(RAINY)[0])
    assert (rain[0][wet, 20] == t.wet[wet, 19]).all()


def test_the_band_counts_what_fell_inside():
    t = world()
    band = grade.league(t)["band"]["replayed"]
    inside = np.abs(correct.at_target(t, t.truth) - t.larger[..., -1])[:, :, 0] <= t.team_half[:, :, 0]
    assert band["all"][0] == [pytest.approx(inside.mean(), abs=6e-5), inside.size] and 0.78 < band["all"][0][0] < 0.82
    assert sum(band[s][0][1] for s in grade.SEASONS) == band["all"][0][1] and band["summer"][0] == [None, 0]


# --- Rain chances -------------------------------------------------------------------------------------------------------
def test_a_curve_by_hand():
    """Said 20% four times and it rained once, 50% twice and never, 90% four times and three times. The middle has to join
    its lower neighbour, because the curve can only rise."""
    chance = np.array([0.2] * 4 + [0.5] * 2 + [0.9] * 4)
    wet = np.array([1, 0, 0, 0, 0, 0, 1, 1, 1, 0], dtype=float)
    got = grade.reliability(chance, wet)
    assert [[round(x, 6) for x in row] for row in got["curve"]] == [[0.2, 0.5, 0.166667, 6], [0.9, 0.9, 0.75, 4]]
    score, mended = np.mean((chance - wet) ** 2), (6 * (1 / 6) * (5 / 6) + 4 * 0.75 * 0.25) / 10
    assert got["off"] == pytest.approx(score - mended) and got["unknown"] == pytest.approx(0.24)
    assert got["off"] + got["unknown"] - got["told"] == pytest.approx(score)


def test_the_league_is_plain_json():
    import json
    assert json.loads(json.dumps(grade.league(world()), allow_nan=False))["v"] == 1 and monthly.plain(np.array([np.nan, 1.0])) == [None, 1.0]


# --- The gallery of failures --------------------------------------------------------------------------------------------
def test_the_worst_misses_are_the_worst_there_are():
    t = world()
    n, d = 7, t.index(date(2025, 9, 14))
    t.truth[n, d, 1], t.truth[n, d - 1:d + 2:2, 1], t.analysis[n, d, 1], t.wet[n, d] = 60, 21, 22.04, 0
    t.live[-20:] = True
    got = grade.failures(t)
    for name in grade.TEMPERATURE:
        rows = got["replayed"][name]
        assert (len(rows), len(got["live"][name])) == (10, 10)
        if name != "same":
            assert rows[0][:3] == [PLACES[n].id, "2025-09-14", 1] and rows[0][4:] == [60, 22.0, 21, 21, 0]
        misses = [abs(said - read) for _, _, _, said, read, *_ in rows]
        assert all(a >= b - 0.11 for a, b in zip(misses, misses[1:]))
        assert not {(r[0], r[1]) for r in rows} & {(r[0], r[1]) for r in got["live"][name]}
    first = t.index(grade.REPLAYED_FROM)
    worst = np.sort(np.nan_to_num(np.abs(t.ai - correct.at_target(t, t.truth))[:, first:-20, 0], nan=-1), axis=None)[-10:]
    assert sorted(abs(r[3] - r[4]) for r in got["replayed"]["ai"]) == pytest.approx(worst, abs=0.11)


# --- The crowd ----------------------------------------------------------------------------------------------------------
def test_the_crowd_meets_every_forecaster_on_the_days_it_bet():
    t = world()
    t.live[-100:] = True
    day = np.arange(t.runs) + 1
    t.bets[:, day, 0] = 5
    t.bets[:, day, 1] = t.truth[:, day, 1] + 0.25
    t.bets[:, day, 2] = t.wet[:, day]
    t.bets[4, :, 1:] = np.nan                                       # a city with too few bets for a middle one
    got = grade.league(t)["crowd"]
    warm, wet = got["temperature"], got["rain"]
    assert (warm["n"], warm["days"], wet["n"]) == (29 * 100, 100, (RAINY.sum() - RAINY[4]) * 100)
    assert len(warm["average"]) == 16 and warm["average"][-1] == 0.25 and wet["average"][-1] == 0
    live = grade.league(t)["temperature"]["live"]["airport"]
    others = [n for n in range(30) if n != 4]
    ours = np.abs(t.ours[others][:, -100:, 0, 1] - t.truth[others][:, day[-100:], 1]).mean()
    assert warm["average"][grade.TEMPERATURE.index("ours")] == pytest.approx(ours, abs=1e-4)
    name, gap, low, high = warm["gaps"][grade.TEMPERATURE.index("ours")]
    assert name == "ours" and gap == pytest.approx(0.25 - ours, abs=1e-4) and low < gap < high < 0
    assert live["n"][0] == 2 * 30 * 100                             # the crowd takes no day from the league


def test_a_crowd_that_is_not_there():
    t = world()
    t.live[-100:] = True
    assert grade.league(t)["crowd"] == {"bets": 0, "temperature": {"n": 0, "days": 0, "average": None, "gaps": None}, "rain": {"n": 0, "days": 0, "average": None, "gaps": None}}


# --- How alike the models are -------------------------------------------------------------------------------------------
def test_models_that_say_the_same_are_near_each_other():
    t, dice = world(), np.random.default_rng(1)
    t.rivals[..., 0] = t.physics + dice.normal(0, 0.2, t.ai.shape)
    t.rivals[..., 1] = t.physics + 5
    got = grade.league(t)["alike"]
    names, at, apart = got["names"], np.array(got["at"][0]), np.array(got["apart"][0])
    one, near, far = (names.index(name) for name in ("physics", "gfs", "graphcast"))
    distance = lambda a, b: np.hypot(*(at[a] - at[b]))
    assert distance(one, near) < 0.3 and distance(one, far) == pytest.approx(5, abs=0.2) and at[one][0] < 0
    assert apart[one, far] == 5 and apart[one, near] == pytest.approx(0.2 * np.sqrt(2 / np.pi), abs=0.01) and 0.5 < got["kept"][0] <= 1
