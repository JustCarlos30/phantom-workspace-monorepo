// Docker de mentira para la E2E: contesta lo que el host actual le pregunta a `docker` (contexto, ps, inspect,
// compose config/logs/up/stop/restart) desde un archivo de estado. No hay demonio, contenedores ni red:
// «iniciar» y «detener» solo cambian ese archivo. Cada invocación se apunta para que la prueba la lea.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import path from 'node:path';

export function runDocker({ home }) {
  const stateFile = path.join(home, 'docker-state.json'), callsFile = path.join(home, 'docker-calls.log');
  const args = process.argv.slice(2);
  appendFileSync(callsFile, `${JSON.stringify(args)}\n`);
  const fail = message => { process.stderr.write(`${message}\n`); process.exit(1); };
  if (existsSync(path.join(home, 'docker-broken'))) fail('Cannot connect to the Docker daemon at unix:///var/run/docker.sock. Is the docker daemon running?');
  const state = existsSync(stateFile) ? JSON.parse(readFileSync(stateFile, 'utf8')) : { containers: [] };
  const print = value => process.stdout.write(typeof value === 'string' ? value : JSON.stringify(value));
  const labels = c => ({
    'com.docker.compose.project': c.project, 'com.docker.compose.service': c.service,
    'com.docker.compose.project.working_dir': c.root, 'com.docker.compose.project.config_files': c.file,
  });

  if (args[0] === 'context' && args[1] === 'show') return print('default\n');
  if (args[0] === 'context' && args[1] === 'inspect') return print([{ Name: args[2], Endpoints: { docker: { Host: 'unix:///nonexistent/phantom-e2e-docker.sock' } } }]);
  if (args[0] !== '--context' || args[1] !== 'default') fail(`docker falso: no entiendo ${args.join(' ')}`);
  const rest = args.slice(2);

  if (rest[0] === 'ps') {
    const filter = rest[rest.indexOf('--filter') + 1] ?? '', at = filter.indexOf('=', 'label='.length);
    const key = filter.slice('label='.length, at), value = filter.slice(at + 1);
    return print(state.containers.filter(c => labels(c)[key] === value).map(c => c.id).join('\n') + '\n');
  }
  if (rest[0] === 'inspect') {
    return print(rest.slice(1).map(id => state.containers.find(c => c.id === id)).filter(Boolean).map(c => ({
      Id: c.id, Name: `/${c.project}-${c.service}-1`, State: { Status: c.status }, Config: { Image: 'e2e:latest', Labels: labels(c) },
      NetworkSettings: { Ports: c.status === 'running' ? c.ports ?? {} : {} }, HostConfig: { PortBindings: c.ports ?? {} },
    })));
  }
  if (rest[0] === 'compose') {
    const value = flag => rest[rest.indexOf(flag) + 1];
    const file = value('-f'), project = value('-p'), root = value('--project-directory');
    /* El compose.yaml de la prueba está escrito como JSON (que es YAML válido): se lee tal cual. */
    const config = JSON.parse(readFileSync(file, 'utf8'));
    if (rest.includes('config')) return print({ name: project, services: config.services });
    const service = rest[rest.indexOf('--') + 1];
    if (!config.services[service]) fail(`no such service: ${service}`);
    if (rest.includes('logs')) return print(`2026-12-07T10:00:00.000Z ${service}  | arrancó el servicio ${service}\n2026-12-07T10:00:01.000Z ${service}  | escuchando\n`);
    const verb = rest.includes('up') ? 'up' : rest.includes('stop') ? 'stop' : rest.includes('restart') ? 'restart' : null;
    if (!verb) fail(`docker falso: no entiendo compose ${rest.join(' ')}`);
    if (config.services[service]['x-e2e-fails'] && verb === 'up') fail(`Error response from daemon: driver failed programming external connectivity: port is already allocated`);
    let container = state.containers.find(c => c.project === project && c.service === service);
    if (!container) {
      if (verb !== 'up') return;
      container = { id: createHash('sha256').update(`${project}/${service}`).digest('hex'), project, service, root, file, ports: config.services[service]['x-e2e-ports'] };
      state.containers.push(container);
    }
    container.status = verb === 'stop' ? 'exited' : 'running';
    writeFileSync(stateFile, JSON.stringify(state));
    return;
  }
  fail(`docker falso: no entiendo ${args.join(' ')}`);
}
