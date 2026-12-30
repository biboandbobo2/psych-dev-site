import { readFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import ts from 'typescript';
import { guideCards } from './guide';

export function routesFrom(source: string) {
  const tree = ts.createSourceFile('AppRoutes.tsx', source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const routes = new Map<string,string>();
  function visit(n: ts.Node, base: string) {
    if ((ts.isJsxSelfClosingElement(n) || ts.isJsxElement(n))) {
      const tag = ts.isJsxElement(n) ? n.openingElement : n;
      if (tag.tagName.getText(tree) === 'Route') {
        const attr = tag.attributes.properties.find(x => ts.isJsxAttribute(x) && x.name.getText(tree) === 'path');
        if (attr && ts.isJsxAttribute(attr) && attr.initializer && ts.isStringLiteral(attr.initializer)) {
          const key = attr.initializer.text;
          const path = key.startsWith('/') ? key : base + '/' + key;
          if (path.startsWith('/_') || key === '*' || path === '/migrate-topics') return;
          const gate = tag.getText(tree).match(/<(RequireAuth|RequireAdmin|RequireCoAdmin)\b/)?.[1] || '';
          routes.set(path,gate);
          base = path;
        }
      }
    }
    ts.forEachChild(n, child => visit(child,base));
  }
  visit(tree,'');
  return routes;
}
export function catalog() {
  const routes = routesFrom(readFileSync('src/app/AppRoutes.tsx','utf8'));
  const cards = guideCards().map(card=>{
    const gate = routes.get(card.path === '/iconography' ? '/iconography/*' : card.path);
    if (gate === undefined) throw Error('Review removed platform path: '+card.path);
    return {...card, gate};
  });
  const inventory = [...routes].sort(([a],[b])=>a.localeCompare(b));
  const revision = createHash('sha256').update(JSON.stringify([cards,inventory])).digest('hex');
  return {version:1, revision, cards, inventory};
}
