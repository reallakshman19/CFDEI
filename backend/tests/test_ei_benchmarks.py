from scripts.run_ei_benchmark_suite import run_all_benchmarks


def test_all_published_ei_and_asme_benchmarks_pass():
    report = run_all_benchmarks()
    failures = [c for c in report["checks"] if not c["passed"]]
    assert report["all_passed"], f"Failed EI benchmarks: {failures}"
