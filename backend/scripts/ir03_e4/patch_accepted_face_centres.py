"""Instrument a separately built pinned adapter; production adapter untouched."""
import sys
from pathlib import Path

p=Path(sys.argv[1]);text=p.read_text()
helper=r'''
// CFDEI IR03-E4 validation observer. Serial, fresh thermowell cases only.
// Capture actual native patch centres at the exact accepted-window callback,
// before any rejected checkpoint reload or next-window displacement read.
namespace {
void cfdeiRecordAcceptedFaceCentres(const Foam::Time& rt, const Foam::fvMesh& mesh, bool init)
{
    if (!std::getenv("CFDEI_CAPTURE_NATIVE_FACE_CENTRES")) return;
    if (Foam::Pstream::parRun()) throw std::runtime_error("CFDEI observer requires serial OpenFOAM");
    const Foam::label patch = mesh.boundaryMesh().findPatchID("thermowell_wall");
    if (patch < 0) throw std::runtime_error("CFDEI observer patch missing");
    const Foam::vectorField current(mesh.boundaryMesh()[patch].faceCentres());
    static Foam::vectorField reference;
    static long window = 0;
    if (init) { reference = current; window = 0; }
    else { ++window; }
    if (current.size() != reference.size() || current.empty())
        throw std::runtime_error("CFDEI observer face identity changed");
    const Foam::fileName dir = rt.path()/"native-face-centres";
    Foam::mkDir(dir);
    const std::string name = init ? "Fluid-FaceCentres.init.csv" : "Fluid-FaceCentres.dt"+std::to_string(window)+".csv";
    const Foam::fileName output = dir/Foam::fileName(name.c_str());
    std::ofstream f(output.c_str());
    if (!f) throw std::runtime_error("CFDEI observer cannot open native face file");
    f << "PosX;PosY;PosZ;CurrentX;CurrentY;CurrentZ;NativeTime;Window\n" << std::setprecision(17);
    for (Foam::label i=0;i<current.size();++i) {
        const auto& r=reference[i]; const auto& x=current[i];
        f << r.x()<<';'<<r.y()<<';'<<r.z()<<';'<<x.x()<<';'<<x.y()<<';'<<x.z()<<';'<<rt.value()<<';'<<window<<'\n';
    }
    f.close();
    if (!f) throw std::runtime_error("CFDEI observer write failed");
}
}
'''
for anchor in ('using namespace Foam;','    // Initialize preCICE and exchange the first coupling data\n    initialize();','    // Advance preCICE\n    advance();'):
    if text.count(anchor)!=1:raise ValueError('Pinned adapter source does not match exact expected anchor: '+anchor)
text=text.replace('using namespace Foam;', '#include "OSspecific.H"\n#include "Pstream.H"\n#include <fstream>\n#include <iomanip>\n#include <cstdlib>\n#include <stdexcept>\nusing namespace Foam;\n'+helper)
text=text.replace('    // Initialize preCICE and exchange the first coupling data\n    initialize();','    // Initialize preCICE and exchange the first coupling data\n    initialize();\n    cfdeiRecordAcceptedFaceCentres(runTime_, mesh_, true);')
text=text.replace('    // Advance preCICE\n    advance();','    // Advance preCICE\n    advance();\n    if (isCouplingTimeWindowComplete()) cfdeiRecordAcceptedFaceCentres(runTime_, mesh_, false);')
p.write_text(text)
