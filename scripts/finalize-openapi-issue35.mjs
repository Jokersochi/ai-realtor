import { execFileSync } from "node:child_process";
import { writeFileSync } from "node:fs";

const file = new URL("../docs/api/openapi.yaml", import.meta.url);
const baseRef = "origin/agent/issue-35-idempotency";
let source = execFileSync("git", ["show", `${baseRef}:docs/api/openapi.yaml`], { encoding: "utf8" });

const marker = "components:\n";
if (!source.includes(marker)) throw new Error("OpenAPI components marker not found");

source = source.replace(
  "  /api/ops/dead-letters/{dead_letter_id}:\n",
  "  /api/ops/dead-letters/{id}:\n",
);
source = source.replace(
  "        - in: path\n          name: dead_letter_id\n",
  "        - in: path\n          name: id\n",
);

const failurePath = `  /api/ops/n8n-failures:
    post:
      tags: [Owner automation]
      summary: Persist a terminal n8n failure and alert the owner
      operationId: createN8nDeadLetter
      x-auth-modes: [automation]
      security:
        - automationSecret: []
      parameters:
        - in: header
          name: x-correlation-id
          required: true
          schema:
            type: string
            maxLength: 128
            pattern: '^[A-Za-z0-9._:/-]+$'
        - in: header
          name: x-n8n-execution-id
          required: true
          schema:
            type: string
            maxLength: 160
      requestBody:
        required: true
        content:
          application/json:
            schema:
              type: object
              additionalProperties: false
              required:
                - environment
                - workflow_id
                - workflow_name
                - execution_id
                - failed_node
                - operation
                - target_path
                - correlation_id
                - failure_class
                - attempt_count
                - replay_payload
              properties:
                owner_id:
                  type: string
                  format: uuid
                  nullable: true
                environment:
                  type: string
                  enum: [development, test, staging, production]
                workflow_id:
                  type: string
                  maxLength: 160
                workflow_name:
                  type: string
                  maxLength: 160
                execution_id:
                  type: string
                  maxLength: 160
                failed_node:
                  type: string
                  maxLength: 160
                operation:
                  type: string
                  maxLength: 160
                target_path:
                  type: string
                  pattern: '^/api/'
                correlation_id:
                  type: string
                  maxLength: 128
                app_request_id:
                  type: string
                  format: uuid
                  nullable: true
                idempotency_key:
                  type: string
                  maxLength: 512
                  nullable: true
                failure_class:
                  type: string
                  enum: [network, timeout, rate_limit, server, client, unknown]
                http_status:
                  type: integer
                  minimum: 100
                  maximum: 599
                  nullable: true
                error_code:
                  type: string
                  maxLength: 120
                  nullable: true
                error_message_redacted:
                  type: string
                  maxLength: 500
                  nullable: true
                attempt_count:
                  type: integer
                  minimum: 1
                  maximum: 3
                replay_payload:
                  type: object
                  additionalProperties: true
      responses:
        '202':
          description: Dead letter persisted; Telegram alert attempted for a new record
          content:
            application/json:
              schema:
                type: object
                required: [data, request_id]
                properties:
                  data:
                    type: object
                    required: [dead_letter_id, deduplicated, alert_status]
                    properties:
                      dead_letter_id:
                        type: string
                        format: uuid
                      deduplicated:
                        type: boolean
                      alert_status:
                        type: string
                        enum: [sent, failed, deduplicated]
                  request_id:
                    type: string
                    format: uuid
        '400':
          description: Invalid failure contract or missing execution header
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ErrorEnvelope'
        '403':
          description: Invalid automation secret
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ErrorEnvelope'
        '409':
          description: Correlation or execution identifiers do not match the headers
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ErrorEnvelope'
        '422':
          description: Replay target is not allowlisted
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ErrorEnvelope'
        '500':
          description: Dead-letter persistence failure
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ErrorEnvelope'
        '503':
          description: Owner or encryption configuration is unavailable
          content:
            application/json:
              schema:
                $ref: '#/components/schemas/ErrorEnvelope'
`;

source = source.replace(marker, () => `${failurePath}${marker}`);
source = source.replace(/version: 0\.1\.0-draft\.\d+/, "version: 0.1.0-draft.43");
writeFileSync(file, source);
