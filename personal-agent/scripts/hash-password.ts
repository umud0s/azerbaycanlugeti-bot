import { hashPassword } from '../src/auth.js';

const chunks: Buffer[] = [];
for await (const c of process.stdin) chunks.push(c as Buffer);
const pw = Buffer.concat(chunks).toString('utf8').replace(/\r?\n$/, '');
if (pw.length < 10) {
  console.error('Parol ən azı 10 simvol olmalıdır.');
  process.exit(1);
}
console.log(await hashPassword(pw));
