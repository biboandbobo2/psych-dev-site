import {expect, it} from 'vitest';
import {catalog,routesFrom} from './catalog';

it('reads nested client routes, omits private tooling and retains login boundaries',()=>{
 const r=routesFrom('<Routes><Route path="/a"><Route path="b" element={<RequireAuth><X/></RequireAuth>}/></Route><Route path="/_debug/test"/></Routes>');
 expect([...r]).toEqual([['/a',''],['/a/b','RequireAuth']]);
});
it('contains public instructions only, tied to the current routes',()=>{
 const doc=catalog();
 expect(doc.cards.length).toBeGreaterThan(30);
 expect(doc.cards.filter(c=>c.path==='/home').length).toBeGreaterThan(1);
 expect(doc.cards.find(c=>c.path==='/notes')?.gate).toBe('RequireAuth');
 expect(doc.cards.find(c=>c.path==='/admin/users')?.gate).toBe('RequireCoAdmin');
 expect(new Set(doc.cards.map(c=>c.title)).size).toBe(doc.cards.length);
 for (const card of doc.cards) {
  expect(card.path).toMatch(/^\/[a-z0-9_/-]+$/);
  expect(card.text.length).toBeLessThan(2200);
  expect(card.text).not.toMatch(/https?:|@|[\w-]{40}/i);
 }
 expect(catalog().revision).toBe(doc.revision);
});
