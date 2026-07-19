import { RGADocument } from './rga';

console.log('--- Test 1: reproduce the PDF example ---');
const seph = new RGADocument('seph');
const opA = seph.insertAfter('ROOT', 'a');
const opB = seph.insertAfter(opA.id, 'b');
const opC = seph.insertAfter(opB.id, 'c');
console.log('seph after typing "abc":', seph.toText()); // expect "abc"

// Mike syncs from seph (has "abc"), then concurrently inserts 'X' between a and b
const mike = new RGADocument('mike');
[opA, opB, opC].forEach((op) => mike.applyOp(op));
const opX = mike.insertAfter(opA.id, 'X');
console.log('mike after inserting X:', mike.toText()); // expect "aXbc"

// Sync X back to seph
seph.applyOp(opX);
console.log('seph after receiving X: ', seph.toText()); // expect "aXbc" — converged

console.log('\n--- Test 2: concurrent inserts at the SAME position, both directions ---');
const alice = new RGADocument('alice');
const base = alice.insertAfter('ROOT', 'a');
const bob = new RGADocument('bob');
bob.applyOp(base);

const opAlice = alice.insertAfter(base.id, '1'); // alice inserts "1" after "a"
const opBob = bob.insertAfter(base.id, '2');     // bob inserts "2" after "a", concurrently

// Cross-apply out of order to prove delivery order doesn't matter
alice.applyOp(opBob);
bob.applyOp(opAlice);

console.log('alice converged to:', alice.toText());
console.log('bob converged to:  ', bob.toText());
console.log('match:', alice.toText() === bob.toText());

console.log('\n--- Test 3: delete + concurrent insert referencing the deleted item ---');
const d1 = new RGADocument('d1');
const dA = d1.insertAfter('ROOT', 'p');
const dB = d1.insertAfter(dA.id, 'q');
const d2 = new RGADocument('d2');
[dA, dB].forEach((op) => d2.applyOp(op));

const del = d1.delete(dB.id);            // d1 deletes "q"
const insAfterQ = d2.insertAfter(dB.id, 'r'); // d2 concurrently inserts "r" after "q"

d1.applyOp(insAfterQ);
d2.applyOp(del);

console.log('d1 converged to:', d1.toText()); // "q" gone but structure still valid -> "pr"
console.log('d2 converged to:', d2.toText());
console.log('match:', d1.toText() === d2.toText());
