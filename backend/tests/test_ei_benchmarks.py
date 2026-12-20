from scripts.run_ei_benchmark_suite import run_all_benchmarks


def test_p1_analytical_screening_regressions():
    report=run_all_benchmarks()
    assert report["all_passed"], [x for x in report["checks"] if not x["passed"]]
    assert report["coverage"]["FIT"]==96
    assert report["coverage"]["AIV"]==12
    assert report["coverage"]["TW"]==22
