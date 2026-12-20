"""EI AVIFF 2008 Table T2-1/T2-2 transcription; review against controlled copy before design use."""
import math

CLASSES = ("stiff", "medium_stiff", "medium", "flexible")


def classify_ei_support_span(od_mm: float, span_length_m: float) -> str:
    if not (math.isfinite(od_mm) and 60 <= od_mm <= 762 and
            math.isfinite(span_length_m) and span_length_m > 0):
        raise ValueError("Span correlation outside 60–762 mm OD or invalid span")
    limits = (
        -1.2346e-5 * od_mm**2 + .020000 * od_mm + 2.0563,
        -1.1886e-5 * od_mm**2 + .025262 * od_mm + 3.3601,
        -1.5968e-5 * od_mm**2 + .033583 * od_mm + 4.4290,
    )
    return next((c for c, limit in zip(CLASSES, limits) if span_length_m <= limit), "flexible")


def compute_ei_fv(d_over_t: float, support_class: str, od_mm: float) -> float:
    if not (math.isfinite(od_mm) and 60 <= od_mm <= 762 and
            math.isfinite(d_over_t) and d_over_t > 2):
        raise ValueError("FIT outside OD/geometry correlation domain")
    d = od_mm
    if support_class == "stiff":
        a, b = 446187 + 646*d + 9.17e-4*d**3, .1*math.log(d)-1.3739
    elif support_class == "medium_stiff":
        a, b = 283921 + 370*d, .1106*math.log(d)-1.501
    elif support_class in ("medium", "flexible"):
        if 219 < d < 273:
            raise ValueError("No Table T2-2 medium/flexible correlation for 219 < OD < 273 mm")
        if d <= 219:
            if support_class == "medium":
                a, b = 13.1-4.75e-3*d+1.41e-5*d*d, -.132+2.28e-4*d-3.72e-7*d*d
            else:
                a, b = 12.22+1.32e-3*d-4.42e-5*d*d, -.164+2.84e-4*d-4.62e-7*d*d
            return math.exp(a*d_over_t**b)
        if support_class == "medium":
            a, b = 150412+209*d, .0815*math.log(d)-1.3269
        else:
            a, b = 49397+41.21*d, .0815*math.log(d)-1.3842
    else:
        raise ValueError("Unknown support class")
    return a*d_over_t**b


def compute_ei_fvf(fluid_type: str, viscosity_pa_s: float) -> float:
    if fluid_type not in ("gas", "liquid", "multiphase"):
        raise ValueError("Unknown fluid phase")
    if not math.isfinite(viscosity_pa_s) or viscosity_pa_s <= 0:
        raise ValueError("Dynamic viscosity must be positive in Pa.s")
    return math.sqrt(viscosity_pa_s/.001) if fluid_type == "gas" else 1.0
