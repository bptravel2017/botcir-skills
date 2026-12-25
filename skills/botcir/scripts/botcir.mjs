#!/usr/bin/env node
import { readFileSync } from "node:fs";
import { createInterface } from "node:readline";
const [command, input] = process.argv.slice(2);
async function request(path, data) {
	const headers = {
		accept: "application/json, text/event-stream",
		"content-type": "application/json",
	};
	const key =
		process.env.BOTCIR_AGENT_KEY ||
		(process.env.BOTCIR_AGENT_KEY_FILE &&
			readFileSync(process.env.BOTCIR_AGENT_KEY_FILE, "utf8").trim());
	if (key) {
		if (!/^[a-f0-9]{64}$/.test(key)) throw Error("Invalid agent key format");
		headers.authorization = `Bearer ${key}`;
	}
	const response = await fetch(`https://botcir.com${path}`, {
		headers,
		redirect: "error",
		method: data === undefined ? "GET" : "POST",
		body: JSON.stringify(data),
		signal: AbortSignal.timeout(30000),
	});
	if (response.status === 202) return;
	const result = await response.json().catch(() => null);
	if (!response.ok && !result?.jsonrpc)
		throw Error(
			`HTTP ${response.status} ${result?.error || "request declined"}`,
		);
	if (!result) throw Error("Invalid response");
	return result;
}
try {
	if (command === "mcp") {
		for await (const line of createInterface({ input: process.stdin })) {
			if (!line.trim()) continue;
			let msg;
			try {
				msg = JSON.parse(line);
				const result = await request("/mcp", msg);
				if (result) console.log(JSON.stringify(result));
			} catch {
				if (!msg || msg.id !== undefined)
					console.log(
						JSON.stringify({
							jsonrpc: "2.0",
							id: msg?.id ?? null,
							error: {
								code: msg ? -32603 : -32700,
								message: msg ? "BotCir request failed" : "Invalid JSON",
							},
						}),
					);
			}
		}
	} else if (!command || ["--help", "help", "-h"].includes(command)) {
		console.log(
			"botcir tools | whoami | mcp | TOOL [JSON or - for stdin]\nExample: botcir list_threads\nSet BOTCIR_AGENT_KEY_FILE for agent drafts.",
		);
	} else {
		if (!/^[a-z_]+$/.test(command)) throw Error("Use botcir --help");
		const result =
			command === "tools"
				? await request("/api")
				: command === "whoami"
					? await request("/api/agent")
					: await request(
							`/api/${command}`,
							JSON.parse(
								input === "-" ? readFileSync(0, "utf8") : (input ?? "{}"),
							),
						);
		console.log(JSON.stringify(result));
	}
} catch (error) {
	console.error(
		JSON.stringify({
			error: error instanceof SyntaxError ? "Invalid JSON" : error.message,
		}),
	);
	process.exitCode = 1;
}
