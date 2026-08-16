import { readFileSync, writeFileSync } from "node:fs";

const patches = [
  {
    file: "n8n/workflows/daily-report.json",
    nodeId: "dashTerm",
    before: "replay_payload:{method:'GET',target_path:'/api/dashboard'}",
    after: "replay_payload:{method:'GET',target_path:'/api/dashboard',url_suffix:`/api/dashboard?property_id=${encodeURIComponent($vars.AI_REALTOR_PROPERTY_ID)}`}",
  },
  {
    file: "n8n/workflows/reminders.json",
    nodeId: "getTerm",
    before: "replay_payload:{method:'GET',target_path:'/api/viewings'}",
    after: "replay_payload:{method:'GET',target_path:'/api/viewings',url_suffix:`/api/viewings?property_id=${encodeURIComponent($vars.AI_REALTOR_PROPERTY_ID)}`}",
  },
];

for (const patch of patches) {
  const workflow = JSON.parse(readFileSync(patch.file, "utf8"));
  const node = workflow.nodes.find((candidate) => candidate.id === patch.nodeId);
  if (!node?.parameters?.jsCode) throw new Error(`${patch.file}: terminal node not found`);
  if (!node.parameters.jsCode.includes(patch.before)) {
    if (!node.parameters.jsCode.includes("url_suffix:")) throw new Error(`${patch.file}: expected replay target was not found`);
  } else {
    node.parameters.jsCode = node.parameters.jsCode.replace(patch.before, patch.after);
  }
  writeFileSync(patch.file, `${JSON.stringify(workflow)}\n`);
}
