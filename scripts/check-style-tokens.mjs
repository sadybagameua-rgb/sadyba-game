/* global URL, console, process */
import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pathToFileURL } from 'node:url';

const namedColors = new Set(`aliceblue antiquewhite aqua aquamarine azure beige bisque black blanchedalmond blue blueviolet brown burlywood cadetblue chartreuse chocolate coral cornflowerblue cornsilk crimson cyan darkblue darkcyan darkgoldenrod darkgray darkgreen darkgrey darkkhaki darkmagenta darkolivegreen darkorange darkorchid darkred darksalmon darkseagreen darkslateblue darkslategray darkslategrey darkturquoise darkviolet deeppink deepskyblue dimgray dimgrey dodgerblue firebrick floralwhite forestgreen fuchsia gainsboro ghostwhite gold goldenrod gray green greenyellow grey honeydew hotpink indianred indigo ivory khaki lavender lavenderblush lawngreen lemonchiffon lightblue lightcoral lightcyan lightgoldenrodyellow lightgray lightgreen lightgrey lightpink lightsalmon lightseagreen lightskyblue lightslategray lightslategrey lightsteelblue lightyellow lime limegreen linen magenta maroon mediumaquamarine mediumblue mediumorchid mediumpurple mediumseagreen mediumslateblue mediumspringgreen mediumturquoise mediumvioletred midnightblue mintcream mistyrose moccasin navajowhite navy oldlace olive olivedrab orange orangered orchid palegoldenrod palegreen paleturquoise palevioletred papayawhip peachpuff peru pink plum powderblue purple rebeccapurple red rosybrown royalblue saddlebrown salmon sandybrown seagreen seashell sienna silver skyblue slateblue slategray slategrey snow springgreen steelblue tan teal thistle tomato transparent turquoise violet wheat white whitesmoke yellow yellowgreen`.split(' '));
const colorLiteral = /#[\da-f]{3,8}\b|\b(?:rgba?|hsla?)\s*\(/i;
const spacingProperty = /^(?:(?:margin|padding)(?:-[\w-]+)?|(?:row-|column-)?gap|border(?:-[\w-]+)?-radius|box-shadow|text-shadow)$/;

function withoutVariables(value) {
  // Ignore token names, but still inspect fallback values.
  return value.replace(/\bvar\s*\(\s*--[\w-]+/g, 'var(');
}

export function styleTokenViolations(source, isTheme = false) {
  const violations = [];
  const clean = source.replace(/\/\*[\s\S]*?\*\//g, '');
  for (const [, property, value] of clean.matchAll(/(?:^|(?<=[;{}\n]))\s*([\w-]+)\s*:\s*([^;{}]+)(?:;|(?=\}))/g)) {
    if (property.startsWith('--') && /!important|\binherit\b/i.test(value)) {
      violations.push(`${property}: !important/inherit must be direct declarations`);
    }
    if (isTheme && /^--(?:scene-)?color-[\da-f]{6,8}$|^--shadow-[\da-f]{8}$/.test(property)) {
      violations.push(`${property}: name tokens by semantic role, not color or hash`);
    }
    if (isTheme) continue;
    const literal = withoutVariables(value);
    if (colorLiteral.test(literal) || (literal.match(/[a-z]+/gi) ?? []).some((word) => namedColors.has(word.toLowerCase()))) {
      violations.push(`${property}: colors must use theme tokens`);
    }
    if (spacingProperty.test(property) && /-?(?:\d*\.)?\d+px\b/i.test(literal)) {
      violations.push(`${property}: spacing, radii and shadows must use theme tokens`);
    }
  }
  if (!isTheme && colorLiteral.test(clean)) violations.push('color literal outside theme.css');
  return violations;
}

async function checkSources() {
  const violations = [];
  async function visit(directory) {
    for (const entry of await readdir(directory, { withFileTypes: true })) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        await visit(path);
        continue;
      }
      if (!/\.(css|ts)$/.test(entry.name)) continue;
      const source = await readFile(path, 'utf8');
      const errors = entry.name.endsWith('.css')
        ? styleTokenViolations(source, path.endsWith('/ui/theme.css'))
        : colorLiteral.test(source) ? ['color literal outside theme.css'] : [];
      // Inline style values in TS use camelCase properties and quoted strings.
      if (entry.name.endsWith('.ts')) {
        for (const [, property, value] of source.matchAll(/['"]?\b([a-zA-Z]+)['"]?:\s*['"]([^'"]+)['"]/g)) {
          const cssProperty = property.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
          if (!/^(?:color|background|fill|stroke|padding|margin|gap|border-radius|box-shadow|text-shadow)/.test(cssProperty)) continue;
          errors.push(...styleTokenViolations(`${cssProperty}: ${value};`));
        }
        for (const [, property, value] of source.matchAll(/\b(fill|stroke|color|background-color)=["']([^"']+)["']/g)) {
          errors.push(...styleTokenViolations(`${property}: ${value};`));
        }
      }
      violations.push(...errors.map((error) => `${path}: ${error}`));
    }
  }
  await visit(new URL('../src/', import.meta.url).pathname);
  if (violations.length) {
    console.error(violations.join('\n'));
    process.exitCode = 1;
  }
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) await checkSources();
