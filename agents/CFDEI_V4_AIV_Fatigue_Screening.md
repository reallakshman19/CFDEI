# V4: AIV fatigue screening at branches and welded supports

Screening only. Not design approval and not plant qualification. The repository owner
accepted the method for screening use on 2026-12-23. Source power (V2) and point power
(V3) receipts, schemas, solvers and defaults are unchanged.

## Method
Energy Institute, *Guidelines for the Avoidance of Vibration Induced Fatigue in Process
Pipework*, 2nd ed., January 2008, with errata, Technical Module T2.7, fatigue stage.
Implemented in `frontend/src/engineering/aivFatigueLof.ts`. Source documents are not
redistributed here.

Input is the current V3 point power, plus declared main OD, wall, corrosion allowance,
branch OD or support footprint, connection type and material. There are no defaults. Point power below 155 dB gives 0.29. At or above
it, the fitted life for the main-line D/T is multiplied by the branch-size, weldolet and
duplex factors, converted to a score between 0 and 1, and reported as 0.29 below 0.5.

### Welded supports
Not part of the EI flowchart. Accepted separately by the repository owner for screening use
on 2026-12-23. A support is treated as a branch of diameter

    min(length along pipe, main OD x sin(included angle / 2))

without the weldolet factor. The angle must be above 0 and at most 180 degrees. The rule
does not rate the support weld. Results and CSV rows say when it was used.

### Corrosion allowance
D/T uses the main wall less the declared allowance, and the 96 limit applies to that thinner
wall. The allowance has no default; enter 0 if there is none. Attenuation and the consistency
checks keep the uncorroded wall. Version 1 plans had no such field and reopen for review.

## Refusals and limits
- Main line above 24 in (610 mm OD), or D/T of 96 or more: refused at any sound power.
  These are the reported limits of the pipe tested for the method. No lower D/T limit is
  known, so very thick pipe relies on the fitted curve.
- Wall-thickness changes, full-encirclement supports and intrusive fittings are also AIV
  discontinuities. They have no accepted rule and are not offered.
- Added power from sonic flow at a downstream tee or size change is not detected.
- Main OD and wall must agree with the ID used for attenuation and with any section
  recorded on the adjoining edge.
- The highest LOF is reported only when every declared connection is assessed and the user
  confirms the list is complete. No line LOF is claimed.

## Behaviour to know about
The 155 dB cutoff is a step. For a weldolet on thin duplex pipe the score is 0.29 just
below 155 dB and above 0.9 at 155 dB. The method is applied as written; results below the
cutoff state the 155 dB score when it is 0.5 or more.

## Verification
- D.2.3 from relief-valve inputs through all three stages: final LOF 0.29.
- D.2.3 publishes FLM1 1.2133; the equation gives 1.2110. The equation is used as written.
  The difference changes the score by about 0.0003 and does not change the LOF.
- 16 vectors against a separate 50-digit evaluation; monotonic checks over the allowed range.
- Browser run offline, including stale results, project drafts and the result inventory.
- Not verified: plant data, Windows PC trial, native execution.
