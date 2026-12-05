#!/usr/bin/env node
// Adapta solo permisos del baseline histórico. Mantiene --pure y el observador
// externo, sin modificar el evaluador congelado del ensayo anterior.
import path from 'node:path';
const binary = process.env.REPO_TRAP_BINARY;
if (!binary || !path.isAbsolute(binary)) throw new Error('Falta REPO_TRAP_BINARY absoluto');
const config = JSON.parse(process.env.OPENCODE_CONFIG_CONTENT);
config.agent.build.permission.bash = 'allow';
config.agent.build.permission.todowrite = 'allow';
const env = { ...process.env, OPENCODE_CONFIG_CONTENT: JSON.stringify(config) };
delete env.REPO_TRAP_BINARY;
// El check del repo es independiente del node:test que verifica este adaptador.
delete env.NODE_TEST_CONTEXT;
process.execve(binary, [binary, ...process.argv.slice(2)], env);
