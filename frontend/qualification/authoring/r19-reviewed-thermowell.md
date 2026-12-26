# R19 bounded opt-in reviewed thermowell elastic beam
Base exact R06 PR38 917a4c1298f6856b9f51c5f5e53b93354c6b7d86. Existing R04 eigen convergence and wet/no-flow authority holds are preserved. New fields blank unless explicitly entered: tip equipment translating mass kg, rotary inertia kg·m², signed uniform prescribed mechanical load N/m, review basis and explicit signed tip load (zero allowed). The existing selectable bilateral root translation/rotation spring model and taper/step profile remain. Both dry/wet matrices include equipment inertia; exactly zero added mass stays dry-only. Multiple point sensor + explicit tip equipment refuses to avoid unexplained double counting. The fields are separate from legacy EI/PTC methods; no inferred hydrodynamic force. Existing default settings unchanged.

Static signed load integration gives displacement, nominal extreme-fibre root stress, moments and opposite root reaction; translation/rotation response is explicitly shown. The requested mesh and independent doubled mesh are both checked, R04 residual and mass normalization remain. First bending eigenpair only, not higher modes or shear/local restraint flexibility.

Independent pre-candidate source: tests/fixtures/r19-r20, checksum manifest unchanged, frozen before candidate. Independent Ritz uniform/taper and independently assembled step reference, exact Castigliano static compliance. Run:

    node scripts/test-r19-reviewed-thermowell.mjs
    node scripts/test-r19-reviewed-thermowell-browser.mjs
    node scripts/test-r04-tw-independent.mjs
    node scripts/test-v6-tw-numerics.mjs

Actual 17/17 groups: 6 physical and 11 negative/zero. Candidate flexible-root uniform, taper and step wet first frequencies 86.493037890 / 50.604888419 / 83.503140194 Hz vs independent 86.493037749 / 50.604887798 / 83.503139748. Six-case max frequency error 2.52e-7 relative, max static displacement error 3.603e-6 and exact nominal root moment/stress. Independently calculated paired dry controls passed. Original R04 18/18, V6 TW 12/12. Actual 1440×900 offline Chromium 158, browser 5/5: legacy empty opt-in, all three new reviewed profile cases through worker and JSON/CSV exports, negative inertia removes prior result. Zero browser errors and external requests. Production build passed, one changed worker only worker-Bxy2lq07.js SHA256 5b43bf43e51fe9eb829e8b40ef43662fe2b85d0620b6636b893a6e097bc5b1d4 on this base. Integrated worker manifest/hosted CI at parent stack not claimed.

Hold: ASME PTC 19.3 wake, pressure capability, damping, fatigue and applicability; actual plant source, local fillet/stress concentrations, shear and higher modes. No EI score, no engineering/plant qualification. User-provided stiffness, inertia and loads are review declarations not authenticated.
