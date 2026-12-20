> Historical supplied v5 report; superseded for screening by P1 evidence. Synthetic solver checks do not prove a live solve.

# Energy Institute (EI AVIFF) & CFD/FSI Benchmark Validation Report (v5)

**Overall Result:** 7 / 7 Benchmarks **PASSED**

| ID | Benchmark | Published Reference | Computed (v5) | Error | Tolerance | Status |
| :--- | :--- | :--- | :--- | :---: | :---: | :---: |
| BM-1 | EI AVIFF Section T2.2.3 FIT (4-Class Stiffness Table) | Stiff=0.16, MedStiff=0.34, Med=0.63, Flex=2.71 (IJCET 2023 EI Benchmark) | stiff=0.16, medium_stiff=0.34, medium=0.62, flexible=2.69 | 1.27% | <= 3.0% | **PASS** |
| BM-2 | EI AVIFF Gas FVF & Table T2-1 Support Span Classifier | FVF=0.1225 (mu=1.5e-5 Pa.s), 4 span classes at OD=323.85mm | FVF=0.1225, 4/4 span bands exact=True | 0.000% | <= 0.1% & exact classes | **PASS** |
| BM-3 | Carucci-Mueller / EI Section T2 AIV PWL & 155 dB Floor | PWL_src=172.28 dB, PWL_node=170.28 dB, <=155 dB screened out | PWL_src=172.28 dB, PWL_node=170.28 dB, LOF=0.82 (low=0.05) | 0.00 dB | <= 0.10 dB | **PASS** |
| BM-4 | ASME PTC 19.3 TW Official Worked Example (Steam Thermowell) | fn_c=2176 Hz, Hc=0.7746, fs=778.8 Hz, r=0.358 < 0.40 (PASS, Re>1e5 gate) | fn_c=2176.6 Hz, Hc=0.7746, fs=778.8 Hz, r=0.358 (limit=0.4, risk=False) | 0.03% | <= 3.0% & PASS verdict | **PASS** |
| BM-5 | 90-Deg Elbow FIT O-Grid, Momentum Balance & St=0.5 PSD Gate | 15/15 RH hexes, +Fx/-Fy momentum balance, St=0.5 peak=36.09 Hz | 15/15 RH hexes (min_det=0.0023494), mom_ok=True, peak=36.25 Hz | 0.45% | <= 5.0% & sign check PASS | **PASS** |
| BM-6 | TNO / Belfroid Dead-Leg FIP Quarter-Wave & Chamfer Drop | f1=74.11 Hz (+/-5%), Chamfer SPL drop >= 6 dB | f1=73.75 Hz, Sharp=174.58 dB -> Chamfered=165.04 dB (-9.5 dB) | 0.49% | <= 5.0% & >= 6 dB reduction | **PASS** |
| BM-7 | Thermowell preCICE FSI + STL snappyHexMesh Case Integrity | Valid precice-config.xml + C3D8 .inp + STL snappyHexMeshDict | TW stress=259.98 MPa (SF=0.63), STL tris=1 | 0.0% | 100% schema/XML/dict pass | **PASS** |
