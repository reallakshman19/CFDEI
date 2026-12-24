"""Validation-only adapter patch, fixed reference finite-volume centroid scatter."""
import sys
from pathlib import Path
p=Path(sys.argv[1]);s=p.read_text()
old='    return this->writeToBuffer(buffer, *Force_, dim);'
new=r'''    if (this->locationType_ != LocationType::faceNodes)
        return this->writeToBuffer(buffer, *Force_, dim);
    if (Foam::Pstream::parRun() || patchIDs_.size()!=1 || dim!=3 || meshConnectivity)
        throw std::runtime_error("CFDEI candidate requires one serial 3D patch");
    const auto& patch=mesh_.boundaryMesh()[patchIDs_.at(0)];
    const auto& pts=patch.localPoints();
    const auto& faces=patch.localFaces();
    const auto& centres=patch.faceCentres();
    // At first write on a fresh undeformed mesh, establish fixed reference
    // interpolation. Triangle fan about arithmetic mean represents polygon
    // centroid via area weights. Reject unresolved native centroid mismatch.
    static std::vector<std::vector<double>> weights;
    static Foam::vectorField refPts;
    if (weights.empty()) {
        refPts=pts;
        weights.resize(faces.size());
        forAll(faces, i) {
            const auto& f=faces[i];
            if (f.size()<3) throw std::runtime_error("Invalid native face");
            Foam::vector mid(Foam::vector::zero);
            forAll(f,j) mid+=pts[f[j]];
            mid/=f.size();
            std::vector<double> areas(f.size());
            double total=0.;
            forAll(f,j) {
                areas[j]=Foam::mag((pts[f[j]]-mid) ^ (pts[f[(j+1)%f.size()]]-mid));
                total+=areas[j];
            }
            if (!(total>0.)) throw std::runtime_error("Degenerate native face");
            weights[i].resize(f.size());
            Foam::vector q(Foam::vector::zero);
            forAll(f,j) {
                double w=1./(3.*f.size())+(areas[j]+areas[(j+f.size()-1)%f.size()])/(3.*total);
                weights[i][j]=w; q+=w*pts[f[j]];
            }
            if (Foam::mag(q-centres[i])>1e-10)
                throw std::runtime_error("Native reference face centroid not reproduced");
        }
    }
    if (weights.size()!=static_cast<size_t>(faces.size()) || refPts.size()!=pts.size())
        throw std::runtime_error("Native patch topology changed");
    std::vector<double> faceBuffer(faces.size()*dim);
    if (this->writeToBuffer(faceBuffer.data(), *Force_, dim)!=faceBuffer.size())
        throw std::runtime_error("Unexpected native face-force count");
    std::fill(buffer,buffer+pts.size()*dim,0.);
    forAll(faces,i) {
        const auto& f=faces[i];
        if (weights[i].size()!=static_cast<size_t>(f.size())) throw std::runtime_error("Face topology changed");
        forAll(f,j) for (unsigned int d=0;d<dim;++d)
            buffer[f[j]*dim+d]+=weights[i][j]*faceBuffer[i*dim+d];
    }
    return pts.size()*dim;'''
assert s.count(old)==1
s=s.replace(old,new)
old='return (this->locationType_ == LocationType::faceCenters);'
assert s.count(old)==1
s=s.replace(old,'return (this->locationType_ == LocationType::faceCenters || this->locationType_ == LocationType::faceNodes);')
s=s.replace('#include "Force.H"','#include "Force.H"\n#include "Pstream.H"\n#include <vector>\n#include <algorithm>\n#include <stdexcept>')
p.write_text(s)
