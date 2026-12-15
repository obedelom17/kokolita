from smartwaste.estimator import fill_pct, hours_to_full, smooth


def test_fill_bounds():
    assert fill_pct(125, 125, 15) == 0
    assert fill_pct(15, 125, 15) == 100
    assert fill_pct(5, 125, 15) == 100
    assert fill_pct(70, 125, 15) == 50


def test_median_rejects_spike():
    assert smooth([60.0, 12.0, 61.0]) == 60.0


def test_eta_linear_growth():
    series = [(h * 3600.0, 10 + 5 * h) for h in range(8)]   # 5 points/heure
    eta = hours_to_full(series)
    assert eta is not None and abs(eta - 11) < 0.01


def test_eta_ignores_data_before_emptying():
    before = [(h * 3600.0, 60 + 5 * h) for h in range(6)]
    after = [((6 + h) * 3600.0, 2 + 2 * h) for h in range(6)]
    eta = hours_to_full(before + after)
    assert eta is not None and abs(eta - 44) < 0.5


def test_eta_none_when_flat_or_short():
    assert hours_to_full([(i * 3600.0, 40.0) for i in range(8)]) is None
    assert hours_to_full([(0.0, 10.0), (3600.0, 20.0)]) is None
