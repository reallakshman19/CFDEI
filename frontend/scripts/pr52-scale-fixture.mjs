// Generated geometry for bounded scale checks; not real-project evidence.
export function makeSyntheticDraft(nodeCount) {
  const nodes = [];
  const components = [];
  const supports = [];
  // Continuous straight run: no implicit elbows at turns, so this generated
  // performance model is a valid geometry-only authoring draft.
  for (let i = 0; i < nodeCount; i++) {
    nodes.push({id: `J${i + 1}`, x: i * 1000, y: 0, z: 0});
  }
  const prof = {
    id: 'P1', geometryOnly: true, geometryUnknownOperating: true,
    description: 'Generated 4in stress profile', material: '', metalDensity: 0,
    nps: '4', schedule: '40', odMm: 114.3, wallMm: 6.02, nominalBoreMm: 102,
    temperatureC: 0, pressureKPa: 0, fluidDensity: 0, insulationMm: 0, insulationDensity: 0, corrosionMm: 0,
  };
  for (let i = 0; i < nodeCount - 1; i++) {
    const id = `E${i + 1}`;
    components.push({
      id, kind: 'PIPE', line: 'STRESS-L1', profileId: 'P1', secondaryProfileId: '',
      from: `J${i + 1}`, center: '', to: `J${i + 2}`, branch: '',
      radiusMm: null, angleDeg: null, dryMassKg: null, hostPipeId: '', hostStationMm: null,
      dimensions: {}, matingFace: '',
    });
    if ((i + 1) % 10 === 0) {
      supports.push({
        id: `S${supports.length + 1}`, hostPipeId: id, stationMm: 500,
        rows: [{kind: 'REST', unilateral: false, gapMm: null, stiffnessNPerMm: null, springRateNPerMm: null}],
      });
    }
  }
  return {
    schema: 'CFDEI-piping-authoring/1',
    name: `Stress-${nodeCount}`,
    basis: 'Synthetic B03 benchmark',
    revision: 1,
    nodes, profiles: [prof], components, supports,
  };
}

