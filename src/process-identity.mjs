import { readFileSync, readlinkSync, readdirSync, statSync } from 'node:fs';

let host;
function hostIdentity() {
  if (process.platform !== 'linux') throw new Error('La recuperación de procesos requiere Linux /proc');
  return host ??= { machine: readFileSync('/etc/machine-id', 'utf8').trim(), boot: readFileSync('/proc/sys/kernel/random/boot_id', 'utf8').trim(), namespace: readlinkSync('/proc/self/ns/pid') };
}

export function processIdentity(pid = process.pid) {
  if (!Number.isSafeInteger(pid) || pid < 1) throw new Error('PID inválido');
  const stat = readFileSync(`/proc/${pid}/stat`, 'utf8');
  const fields = stat.slice(stat.lastIndexOf(')') + 2).trim().split(/\s+/);
  return { ...hostIdentity(), pid, start: fields[19], group: Number(fields[2]), session: Number(fields[3]), uid: statSync(`/proc/${pid}`).uid, state: fields[0] };
}

export function processStatus(expected) {
  if (!expected?.start || !expected.machine || !expected.boot || !expected.namespace) return { status: 'unknown', reason: 'Falta identidad persistida del proceso' };
  try {
    const currentHost = hostIdentity();
    if (currentHost.machine !== expected.machine) return { status: 'foreign', reason: 'Estado de otra máquina' };
    if (currentHost.boot !== expected.boot) return { status: 'gone', reason: 'Arranque anterior de esta máquina' };
    if (currentHost.namespace !== expected.namespace) return { status: 'foreign', reason: 'Otro namespace de procesos' };
    const observed = processIdentity(expected.pid);
    if (observed.start !== expected.start || observed.uid !== expected.uid) return { status: 'reused', reason: 'PID reutilizado; no pertenece al intento', observed };
    return { status: ['Z', 'X'].includes(observed.state) ? 'gone' : 'alive', observed };
  } catch (error) {
    if (['ENOENT', 'ESRCH'].includes(error.code)) return { status: 'gone' };
    return { status: 'unknown', reason: error.message };
  }
}

export function groupMembers(identity) {
  const local = hostIdentity();
  if (local.machine !== identity.machine || local.boot !== identity.boot || local.namespace !== identity.namespace) throw new Error('Grupo de procesos fuera de este entorno');
  const members = [];
  for (const name of readdirSync('/proc')) {
    if (!/^\d+$/.test(name)) continue;
    try {
      const member = processIdentity(Number(name));
      if (member.group === identity.group && member.session === identity.session && !['Z', 'X'].includes(member.state)) members.push(member);
    } catch (error) { if (!['ENOENT', 'ESRCH', 'EACCES'].includes(error.code)) throw error; }
  }
  return members;
}
