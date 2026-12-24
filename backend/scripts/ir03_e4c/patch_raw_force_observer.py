"""Extend the accepted-window observer: capture independently computed FV face forces."""
import sys
from pathlib import Path
p=Path(sys.argv[1]);s=p.read_text()
s=s.replace('#include "OSspecific.H"','#include "OSspecific.H"\n#include "volFields.H"')
anchor='    f << "PosX;PosY;PosZ;CurrentX;CurrentY;CurrentZ;NativeTime;Window\\n" << std::setprecision(17);'
assert s.count(anchor)==1
s=s.replace(anchor,r'''    const auto& rawForce = mesh.lookupObject<Foam::volVectorField>("Force").boundaryField()[patch];
    if (rawForce.size()!=current.size()) throw std::runtime_error("FV force count mismatch");
    f << "PosX;PosY;PosZ;CurrentX;CurrentY;CurrentZ;NativeTime;Window;ForceX;ForceY;ForceZ\n" << std::setprecision(17);''')
anchor='        f << r.x()'
assert s.count(anchor)==1
start=s.index(anchor); end=s.index('\n',start)
s=s[:start]+r'''        const auto& q=rawForce[i];
        f << r.x()<<';'<<r.y()<<';'<<r.z()<<';'<<x.x()<<';'<<x.y()<<';'<<x.z()<<';'<<rt.value()<<';'<<window<<';'<<q.x()<<';'<<q.y()<<';'<<q.z()<<'\n';'''+s[end:]
p.write_text(s)
