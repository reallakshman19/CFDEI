import type {NetworkWarning} from '../workspace/networkInputChecks';

/** Advisory list: the network draft remains separate from the scalar and CAD cases. */
export default function NetworkInputWarnings({scope,warnings,pending,error}:{scope:string;warnings:NetworkWarning[];pending:boolean;error:string}){
 return <section className="engineering-receipt" data-network-input-checks={scope} aria-label={`${scope} network input checks`}>
  <h3>{scope} network input checks</h3>
  <p>Checks the current committed {scope} network case only. Advisory warnings do not change the case or establish engineering qualification.</p>
  {pending&&<p role="status">An editor preview has uncommitted changes; apply or cancel it to check those changes.</p>}
  {error&&<p>Current request remains unassessed: {error}</p>}
  {warnings.length?<ul>{warnings.map((warning,index)=><li key={`${warning.code}-${index}`} data-warning-code={warning.code}>{warning.message}</li>)}</ul>:<p>{error?"No additional field warnings. The authoritative request remains unassessed.":pending?"No additional committed-case field warnings. Pending edits are not assessed.":"No issues found in the checks listed here. Other requirements may remain unassessed."}</p>}
 </section>;
}
