# CFDEI PR #1 — P3A/P3B engineering concept
20 Dec 2026, Asia/Muscat. Principal objective: create functioning engineering-development
solver cases without claiming machinery/pipeline safety. Keep draft PR #1 unmerged.
P2 parent aa8eb68e74ea2f10bb5b691927c3872ec2c28763; tested P3 code
115bca058c27dafcf9b7308ae5cd4c2ca3fdb604, tree 1d624dfee1a48baccc898647ad4575bd5d653e6a.
Base main aa169f5251a5b9dc8df8f2b2c20f5ee3ef954760 unchanged.
Original roadmap: prior CFDEI-phasewise-execution-plan.md in the established CFDEI Drive folder.

## Production functionality and scope
- Actual OpenCFD v2512 image digest c00f5e69cb3e8f6b89a28d4768420511cdaebdac31ebbf2fb836ca4d7c572c14.
  Case builders, real solver invocation and native postprocessor shared with worker.
- Circular 15-block 90° elbow O-grid, explicit one-bend geometry contract, actual
  serial and two-rank RANS precursor, reconstruct and transfer internal fields only
  (U/p/k/omega/nut) without replacing DES BCs or physical time.
- Dead-leg geometry is conformal AREA-EQUIVALENT SQUARE, not circular pipe.
  Nine header blocks, one branch block plus optional tapered chamfer block; face
  incidence own external-only patches and correct normal directions. Real ideal-gas
  EOS with Cp/gamma from specified c,T,molar mass, density discrepancy recorded;
  acoustic timestep capped, branch initialized quiescent, real WALE and rhoPimpleFoam.
- Native v2512 flat force.dat/moment.dat headers have total, pressure, viscous xyz;
  optional porous set. Strict shape, total sum, timestamps, restart precedence;
  anti-alias SOS before resampling, static time-weighted mean and zero-mean dynamic
  loads, active right-handed Rz Ry Rx, Welch density, neutral CSV/XML and CalculiX cards.
  CalculiX CLOAD dynamic-step integration and CAESAR native import are not proven.
- UI exposes input density, P/T/MW, acoustic speed, chamfer, target rate and cutoff;
  no green FIP clearance or momentum validation badge. P2 secure static Pages client
  and private API remain separate (Pages cannot run solver).

## Genuine earlier campaign and adverse findings
Third GitHub Actions run 50569810709: 18 actual meshes passed, 12 actual solver
histories completed (six RANS+IDDES elbow, six compressible LES tee);
45,600 native force/probe records and 45,600 moment records. Original parser rejected
native flat rows; corrected parser replayed every exact raw artifact. Earlier two
attempts exposed shell sourcing with errexit and overly strict release spelling.
Full SHA-verified Drive evidence:
https://drive.google.com/file/d/1_7UkNtlanvlQTSd_e1_vTU-i_R-wy1y6/view
SHA256 3bd00371573bbde72be665555edf20a4f912de9f3f75e6964ce51c2811e87c7e.
R/D 1,1.5,2.5: coarse-to-medium axial RMS 198.20→89.91, 204.34→92.33,
216.25→97.55 N; peaks 141.51→84.91 Hz (about 55% RMS reduction, not convergence).
Short tee quarter-wave target 394.55 Hz: 380.0→396.04 Hz; pressure RMS
38.80→28.81 Pa. Longer sharp tee target 248 Hz: 220→220 Hz, 55.65→38.53 Pa.
Chamfer 248 Hz: 40→237.62 Hz, 57.31→28.22 Pa; not a demonstrated mitigation.
Final native run 50570320707 executes corrected code and records wall y+, Courant,
last linear residuals and exports. RANS 40-iteration precursor and 0.12 s elbow/
0.055 s tee are deliberate short solver benchmarks, not convergence runs. Fine
meshes checked but not solved. No physical plant qualification, controlled EI/ASME
tables, independent experimental CFD data, preCICE/CalculiX, actual native CAESAR,
or circular branch validation claimed.

## Falsifiers and review guidance
C1 actual elbow positive-volume mesh and patch normals; C2 tee block face incidence,
true chamfer and area-equivalent geometry; C3 real precursor five-field transfer and
IDDES forces/moments, serial+MPI; C4 actual compressible EOS/energy/wave boundary
and cap pressure vs c/(4L), no lock-in clearance; C5 exact native flat header and
signed pressure+viscous total, restarted records, mean/filter/PSD, unit exports.
G1 analytical active Euler rotation and actual browser submitted values/provenance;
G2 6 variants ×3 mesh levels, two actual live histories per variant, report uncertainty.
Handoff: independent reviewer must not adopt the implementation's own reference
as ground truth. No merge/deploy; owner authorization separate.

## Final exact-code verification
Final run 50570320707 was green on all six matrix jobs. Unchanged live input cases,
18/18 checkMesh and 12/12 solved histories, 45,600 force + 45,600 moment records,
43,440 scalar pressure records, 12 native y+ histories. Independent file replay
verified outward boundary block faces, no internal faces in patches, no duplicates,
correct inlet/outlet/cap directional dots, native sums/monotone times and zero-mean
exports. Maximum nonorthogonality 50.3893°, minimum positive volume 1.11638e-7 m³.
Final elbow Fx RMS coarse→medium 198.199→90.489, 204.342→92.315,
216.245→97.548 N. Actual native bend average y+ at last sample approximately
451–456 coarse and 298–300 medium; no mesh-independence or near-wall qualification.
Final tee RMS/frequencies as third replay within recorded precision. Fine meshes
quality checked only. 59/59 hosted pytest on actual PostgreSQL/Redis/Celery; API +
frontend images, JVM/migrations, nginx, static Pages build green. Actual local
Chromium API/Celery journey submitted edited P/T/molar mass/rate/edge; explicitly
synthetic regression output, no claim of a live web→solver worker job.
