#!/usr/bin/env node
// Creates an n8n owner account (fresh instance only), signs in, triggers
// the most recently imported workflow, and polls until it completes.
//
// NOTE: This script uses n8n's internal /rest/* API, which is unversioned and
// private. The pinned image in docker-compose.yml keeps it stable — revisit
// these endpoints after any n8n image version bump.
//
// Usage:
//   node scripts/execute-workflow.mjs
//
// Optional env vars:
//   N8N_URL            (default: http://localhost:5678)
//   N8N_CONTAINER      (default: n8n-nodes-enterspeed-n8n-1)
//   N8N_WORKFLOW_NAME  (default: Fetch, Transform and Re-ingest)
//   N8N_EXECUTION_OUT  a file to write the finished execution to, as
//                      { status, error, nodes: { [node]: run data } }, so a
//                      caller can check what each node output
//   N8N_AUTH_COOKIE_FILE  a file to keep the sign-in cookie in between runs.
//                      n8n limits sign-ins per minute, so a caller that runs
//                      many workflows in a row passes one file to them all

import { execSync } from 'child_process';
import { existsSync, readFileSync, rmSync, writeFileSync } from 'fs';
import { signIn as n8nSignIn, summarise, unflatten } from './n8n-api.mjs';

const N8N_URL = process.env.N8N_URL ?? 'http://localhost:5678';
const CONTAINER = process.env.N8N_CONTAINER ?? 'n8n-nodes-enterspeed-n8n-1';
const WORKFLOW_NAME = process.env.N8N_WORKFLOW_NAME ?? 'Fetch, Transform and Re-ingest';
const EXECUTION_OUT = process.env.N8N_EXECUTION_OUT;
const COOKIE_FILE = process.env.N8N_AUTH_COOKIE_FILE;

async function post(path, body, headers = {}) {
  const res = await fetch(`${N8N_URL}${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  return res;
}

async function get(path, headers = {}) {
  const res = await fetch(`${N8N_URL}${path}`, { headers });
  return res;
}

// Prints the node that failed and its error, so a red CI run says why.
function reportFailure(execution) {
  let runData;
  try {
    const data = typeof execution.data === 'string' ? unflatten(execution.data) : execution.data;
    runData = data?.resultData;
  } catch (err) {
    console.error(`Could not read the execution's run data: ${err.message}`);
    return;
  }
  if (!runData) return;
  // A Code node's thrown message reaches here split at a colon into `message`
  // and `description`; the first line of its stack still holds it whole.
  const describe = (error) => {
    const thrown = error.stack?.split('\n')[0].replace(/^\w*Error: /, '');
    const parts = thrown ? [thrown] : [error.message, error.description];
    if (error.httpCode) parts.push(`HTTP ${error.httpCode}`);
    return parts.filter(Boolean).join(' | ');
  };
  if (runData.lastNodeExecuted) console.error(`Last node executed: ${runData.lastNodeExecuted}`);
  for (const [node, runs] of Object.entries(runData.runData ?? {})) {
    for (const run of runs ?? []) {
      if (run?.error) console.error(`Node "${node}" failed: ${describe(run.error)}`);
    }
  }
  if (runData.error) console.error(`Execution error: ${describe(runData.error)}`);
}

// Find the workflow by name, before signing in: the CLI call takes seconds, and
// n8n closes an idle keep-alive connection that the run request would reuse.
// n8n's CLI can print startup notices (e.g. telemetry status) to stdout ahead
// of the JSON payload, so parse from the first '[' rather than the raw output.
const exported = execSync(`docker exec ${CONTAINER} n8n export:workflow --all 2>/dev/null`, { encoding: 'utf-8' });
const workflows = JSON.parse(exported.slice(exported.indexOf('[')));
const workflow = workflows.find((w) => w.name === WORKFLOW_NAME);
if (!workflow) {
  console.error(`Workflow "${WORKFLOW_NAME}" not found. Available: ${workflows.map((w) => w.name).join(', ')}`);
  process.exit(1);
}
const workflowId = workflow.id;
console.log(`Triggering workflow: ${workflow.name} (${workflowId})`);

// Set up the owner account on a fresh instance (no-op if it exists) and sign in.
async function signIn() {
  console.log('Signing in...');
  let cookie;
  try {
    ({ Cookie: cookie } = await n8nSignIn(N8N_URL));
  } catch (error) {
    console.error(error.message);
    process.exit(1);
  }
  if (COOKIE_FILE) writeFileSync(COOKIE_FILE, cookie);
  return cookie;
}

const trigger = (cookie) =>
  post(`/rest/workflows/${workflowId}/run`, { runData: {}, startNodes: [], destinationNode: '' }, { Cookie: cookie });

// Reuse a kept cookie; sign in when there is none or n8n no longer takes it.
let cookie = COOKIE_FILE && existsSync(COOKIE_FILE) ? readFileSync(COOKIE_FILE, 'utf-8').trim() : await signIn();
let runRes = await trigger(cookie);
if (runRes.status === 401 && COOKIE_FILE) {
  rmSync(COOKIE_FILE, { force: true });
  cookie = await signIn();
  runRes = await trigger(cookie);
}
const authHeader = { Cookie: cookie };

// The execution the run started.
const runBody = await runRes.json();
const execId = runBody.data?.executionId;
if (!execId) {
  console.error('No executionId in trigger response:', JSON.stringify(runBody));
  process.exit(1);
}
console.log(`Execution ID: ${execId}`);

function writeExecution(status, execution) {
  if (!EXECUTION_OUT) return;
  writeFileSync(EXECUTION_OUT, JSON.stringify(summarise(status, execution)));
}

// Poll until done. A workflow can poll Delivery itself (bulk-save-and-delete
// waits up to 90 s for entities to appear and again for them to disappear), so
// allow up to 5 minutes.
for (let i = 0; i < 100; i++) {
  await new Promise((r) => setTimeout(r, 3000));
  const statusRes = await get(`/rest/executions/${execId}`, authHeader);
  const statusBody = await statusRes.json();
  const status = statusBody.data?.status ?? statusBody.status;
  console.log(`Status: ${status}`);
  if (status === 'success') {
    writeExecution(status, statusBody.data);
    process.exit(0);
  }
  if (status === 'error' || status === 'crashed') {
    writeExecution(status, statusBody.data);
    console.error('Workflow execution failed');
    reportFailure(statusBody.data ?? statusBody);
    process.exit(1);
  }
}
console.error('Timed out waiting for workflow execution');
process.exit(1);
