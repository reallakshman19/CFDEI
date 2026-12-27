import {useMemo, useState} from 'react';
import {checkAuthoringReadiness, type ReadinessIssue, type ReadinessMethod} from '../engineering/uxml/authorReadiness';
import type {AuthorDraft} from '../engineering/uxml/pipingAuthoring';

const methods: {value: ReadinessMethod; label: string}[] = [
  {value: 'DIRECT', label: 'General model'},
  {value: 'FIT', label: 'FIT'},
  {value: 'FIP', label: 'FIP'},
  {value: 'AIV', label: 'AIV'},
  {value: 'TW', label: 'Thermowell'},
  {value: 'SBC', label: 'SBC'},
  {value: 'TRANS', label: 'Transient'},
  {value: 'CAV_FLASH', label: 'Cavitation / flashing'},
];

type Props = {
  draft: AuthorDraft;
  method: ReadinessMethod;
  onMethodChange: (method: ReadinessMethod) => void;
  onLocate: (target: ReadinessIssue['target']) => void;
};

/** Read-only diagnostics: results never alter the model or block export. */
export function AuthoringChecksPanel({draft, method, onMethodChange, onLocate}: Props) {
  const report = useMemo(() => checkAuthoringReadiness(draft, method), [draft, method]);
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? report.issues : report.issues.slice(0, 100);
  const warnings = report.issues.filter(issue => issue.severity === 'warning').length;
  return <section aria-label="Model checks" className="authoring-checks">
    <h3>Model checks</h3>
    <p>Warnings help review the current model. They do not change it or restrict export.</p>
    <label>Calculation
      <select aria-label="Calculation for model checks" value={method}
        onChange={event => onMethodChange(event.target.value as ReadinessMethod)}>
        {methods.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
      </select>
    </label>
    <p role="status">{warnings} warning{warnings === 1 ? '' : 's'} · {report.connectedGroups} connected group{report.connectedGroups === 1 ? '' : 's'}</p>
    {report.issues.length === 0 && <p>No model warnings found by these checks. Separate calculation inputs may still need review.</p>}
    {report.issues.length > 0 && <ul aria-label="Model check findings">
      {shown.map((issue, index) => <li key={`${issue.code}:${issue.target.kind}:${issue.target.id ?? ''}:${index}`}>
        <strong>{issue.severity === 'warning' ? 'Warning' : 'Information'} · {issue.category}</strong>
        <div>{issue.message}</div>
        <small>{issue.action}</small>
        {issue.target.id && <button type="button" onClick={() => onLocate(issue.target)} aria-label={`Locate ${issue.target.kind} ${issue.target.id}`}>
          Locate {issue.target.id}
        </button>}
      </li>)}
    </ul>}
    {report.issues.length > 100 && <button type="button" onClick={() => setExpanded(value => !value)}>
      {expanded ? 'Show first 100 findings' : `Show all ${report.issues.length} findings`}
    </button>}
    {report.methodChecks.length > 0 && <section aria-label="Calculation input review">
      <h4>Calculation inputs</h4>
      <p>These inputs belong to the calculation workspace and are not assessed from the authoring draft.</p>
      <ul>{report.methodChecks.map((check, index) => <li key={`${check.location}:${check.label}:${index}`}>
        <strong>Not assessed:</strong> {check.label} <small>({check.location})</small>
      </li>)}</ul>
    </section>}
  </section>;
}
