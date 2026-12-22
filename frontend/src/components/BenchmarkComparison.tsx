import {referenceMatchLabel} from "../engineering/casePresentation";
import {benchmarkComparisons,describeExpected,type Benchmark} from "../engineering/benchmarks";
import type {EngineeringResult} from "../engineering/values";

export function BenchmarkComparison({benchmark,result}:{benchmark:Benchmark;result:EngineeringResult|null}){
  const display=(n:number|null)=>n===null?"—":describeExpected(n);
  return <div className="benchmark-note" data-benchmark-loaded>
    <strong>Reference reproduction · {benchmark.label}</strong>
    <p className="reference-qualification">A reference match checks the frozen fixture only. It is not an engineering pass or plant qualification. A matched “Not assessed” metric remains not assessed.</p>
    <p>{benchmark.id} · {benchmark.source}{benchmark.edition?" · "+benchmark.edition:""}
      {benchmark.locator?" · "+benchmark.locator:""}{benchmark.originId?" · "+benchmark.originId:""}</p>
    {benchmark.note&&<p>{benchmark.note}</p>}
    <div className="comparison-scroll" tabIndex={0} role="region" aria-label="Benchmark results">
      <table aria-label="Benchmark comparison"><thead><tr>
        {["Metric","Basis","Reference","Calculated","Signed error","Absolute error","Relative error","Tolerance","Reference match"].map(label=><th key={label} scope="col">{label}</th>)}
      </tr></thead><tbody>{benchmarkComparisons(benchmark,result?.values).map(row=><tr key={row.basis+row.key}>
        <th scope="row">{row.key.replace(/_/g," ")}{row.unit?" ("+row.unit+")":""}</th><td>{row.basis}</td>
        <td>{describeExpected(row.reference)}</td><td>{row.actual===undefined?"—":describeExpected(row.actual)}</td>
        <td>{display(row.signedError)}</td><td>{display(row.absoluteError)}</td>
        <td>{row.relativeError===null?"—":(row.relativeError*100).toFixed(3)+"%"}</td>
        <td>{row.limit===null?"—":"±"+display(row.limit)}</td><td data-reference-match={row.verdict}>{referenceMatchLabel(row.verdict)}</td>
      </tr>)}</tbody></table>
    </div>
  </div>;
}
