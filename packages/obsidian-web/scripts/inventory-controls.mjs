import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';

const repo = path.resolve(import.meta.dirname, '../../..');
const root = path.join(repo, 'packages/obsidian-web/src');
const files = (directory) =>
  fs
    .readdirSync(directory, { withFileTypes: true })
    .flatMap((entry) =>
      entry.isDirectory()
        ? files(path.join(directory, entry.name))
        : [path.join(directory, entry.name)]
    );
const usages = new Map();
const controls =
  /^(button|input|select|textarea|a|Link|Button|MotionButton|Input|Textarea|Checkbox|Switch|Slider|Combobox|SpringTabs|RadioGroupItem|SelectTrigger|SelectItem|DropdownMenuItem|DropdownMenuTrigger|PopoverTrigger|DialogTrigger|SheetTrigger|TabsTrigger|TooltipTrigger|AlertDialogCancel|AlertDialogAction|PlayerTimeline)$/;
for (const file of files(root).filter(
  (name) =>
    name.endsWith('.tsx') &&
    !name.includes('__tests__') &&
    !path.relative(root, name).split(path.sep).includes('dev')
)) {
  const source = fs.readFileSync(file, 'utf8');
  const ast = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, ts.ScriptKind.TSX);
  const visit = (node) => {
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = node.tagName.getText(ast);
      const role = node.attributes.properties.find(
        (attribute) => ts.isJsxAttribute(attribute) && attribute.name.getText(ast) === 'role'
      );
      if (
        controls.test(tag) ||
        (role && /slider|button|tab|radio|checkbox|combobox/.test(role.getText(ast)))
      ) {
        const line = ast.getLineAndCharacterOfPosition(node.getStart(ast)).line + 1;
        const relative = path.relative(repo, file).replaceAll('\\', '/');
        const key = tag + (role ? ` (${role.getText(ast)})` : '');
        usages.set(key, [...(usages.get(key) ?? []), `${relative}:${line}`]);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(ast);
}
const rows = [...usages].sort(([a], [b]) => a.localeCompare(b));
const total = rows.reduce((sum, [, locations]) => sum + locations.length, 0);
const text =
  `# Reel interactive component inventory

Generated from the active React application by \`node packages/obsidian-web/scripts/inventory-controls.mjs\`. Excludes tests and the development showcase. A usage inside a mapped list represents every data-bound instance. All application actions use the shared Button. Its bare/custom variant preserves composite artwork/row geometry, selection chips, carousel indicators and media-specific controls while sharing focus, disabled handling, press feedback and touch rules. Radix primitives own their internal native buttons. Vue packages are the legacy application, outside the active Reel Next.js entry point.

${total} static control usages across ${rows.length} tag/role groups.

| Control | Count | Locations |
| --- | ---: | --- |
` +
  rows
    .map(
      ([tag, locations]) =>
        `| ${tag.replaceAll('|', '&#124;')} | ${locations.length} | ${locations.map((location) => '`' + location + '`').join('<br>')} |`
    )
    .join('\n') +
  '\n';
const outputPath = path.join(repo, 'docs', 'reports', 'REEL_COMPONENT_INVENTORY.md');
fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, text);
console.log(`Recorded ${total} interactive usages in docs/reports/REEL_COMPONENT_INVENTORY.md`);
