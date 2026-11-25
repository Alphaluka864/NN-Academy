#!/usr/bin/env node
/**
 * Document 16 §11.4 Post-Deployment Automated Smoke Verification CLI
 * Usage: node infrastructure/scripts/smoke-test.mjs --base-url http://127.0.0.1:3000
 */

const baseArgIdx = process.argv.indexOf('--base-url');
const baseUrl = (
  (baseArgIdx !== -1 && process.argv[baseArgIdx + 1]) ||
  process.env.TARGET_BASE_URL ||
  'http://127.0.0.1:3000'
).replace(/\/+$/, '');

async function assertJson(path, validate) {
  const res = await fetch(`${baseUrl}${path}`);
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    throw new Error(`${path} returned non-JSON HTTP ${res.status}`);
  }
  validate(res.status, json);
  return json;
}

async function main() {
  const started = Date.now();
  const checks = [];

  // 1. Frontend entrypoint check
  const htmlRes = await fetch(`${baseUrl}/`);
  if (!htmlRes.ok) {
    throw new Error(`GET / returned HTTP ${htmlRes.status}`);
  }
  checks.push({ step: 'frontend-root', status: htmlRes.status });

  // 2. Liveness check
  await assertJson('/health/live', (status, json) => {
    if (status !== 200 || !json.ok || json.status !== 'ALIVE') {
      throw new Error(`/health/live failed: status=${status}`);
    }
  });
  checks.push({ step: 'health-live', status: 200 });

  // 3. Readiness & dependency check
  const ready = await assertJson('/health/ready', (status, json) => {
    if (status !== 200 || !json.ok) {
      throw new Error(`/health/ready failed: status=${status} body=${JSON.stringify(json)}`);
    }
  });
  checks.push({ step: 'health-ready', status: ready.status });

  // 4. Simulation numerical verification
  const sim = await fetch(`${baseUrl}/api/v1/simulations/forward-pass`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      network: { layers: [2, 1], activation: 'linear' },
      inputs: [4, 5],
      weights: { layer_1: [[2, 3]] },
      biases: { layer_1: [1] },
    }),
  });
  const simJson = await sim.json();
  const y = simJson?.data?.output?.[0];
  if (sim.status !== 200 || Math.abs(y - 24) > 1e-6) {
    throw new Error(`Simulation smoke check failed: status=${sim.status}, y=${y}`);
  }
  checks.push({ step: 'simulation-forward-pass', output: y });

  // 5. Operations architecture specification endpoint
  await assertJson('/api/v1/operations/architecture', (status, json) => {
    if (status !== 200 || !json?.data?.architecture?.alertRules?.length) {
      throw new Error('/api/v1/operations/architecture failed');
    }
  });
  checks.push({ step: 'operations-architecture', status: 200 });

  // 6. Delivery plan & milestone DAG integrity endpoint
  await assertJson('/api/v1/delivery/plan', (status, json) => {
    const plan = json?.data?.plan;
    if (status !== 200 || !plan?.dependencyDagValid || plan?.milestones?.length !== 11) {
      throw new Error('/api/v1/delivery/plan failed');
    }
  });
  checks.push({ step: 'delivery-plan', status: 200 });

  // 7. Repository standards & boundary governance endpoint
  await assertJson('/api/v1/standards/overview', (status, json) => {
    const overview = json?.data?.overview;
    if (status !== 200 || overview?.definitionOfDone14?.length !== 14 || overview?.finalPrinciples?.length !== 10) {
      throw new Error('/api/v1/standards/overview failed');
    }
  });
  checks.push({ step: 'standards-overview', status: 200 });

  // 8. Development environment & deployment runbook endpoint
  await assertJson('/api/v1/environment/runbook', (status, json) => {
    const runbook = json?.data?.runbook;
    if (status !== 200 || runbook?.troubleshootingRunbook?.length !== 6 || runbook?.finalAcceptanceCriteria?.length !== 12) {
      throw new Error('/api/v1/environment/runbook failed');
    }
  });
  checks.push({ step: 'environment-runbook', status: 200 });

  // 9. Product governance & release management endpoint
  await assertJson('/api/v1/governance/overview', (status, json) => {
    const overview = json?.data?.overview;
    if (status !== 200 || overview?.releaseAcceptanceGates10?.length !== 10 || overview?.finalGovernanceRules12?.length !== 12) {
      throw new Error('/api/v1/governance/overview failed');
    }
  });
  checks.push({ step: 'governance-overview', status: 200 });

  console.log(
    JSON.stringify({
      ok: true,
      baseUrl,
      durationMs: Date.now() - started,
      checks,
    })
  );
}

main().catch((err) => {
  console.error(JSON.stringify({ ok: false, baseUrl, error: err.message }));
  process.exit(1);
});
