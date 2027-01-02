import { existsSync, readFileSync, realpathSync, statSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';

const ADVISOR_ROW_ID = 'auxiliary-model-deep-ptc-discussion';
const ADVISOR_PACKAGE_PATH = 'lib/advisor-slot';

function advisorRows(cordisPatch) {
  const lines = cordisPatch.split(/\r?\n/u);
  const rows = [];

  for (let index = 0; index < lines.length; index++) {
    const header = /^([ \t]*)-\s+id:\s*auxiliary-model-deep-ptc-discussion\s*$/u.exec(lines[index]);
    if (!header) continue;

    const indent = header[1].length;
    let end = index + 1;
    while (end < lines.length) {
      const line = lines[end];
      const sibling = /^([ \t]*)-\s+id:/u.exec(line);
      const leadingWhitespace = /^[ \t]*/u.exec(line)[0].length;
      if ((sibling && sibling[1].length <= indent) || (line.trim() && leadingWhitespace <= indent)) break;
      end++;
    }

    const directIndent = indent + 2;
    const names = lines.slice(index + 1, end).flatMap(line => {
      const field = /^([ \t]*)name:\s*(.*?)\s*$/u.exec(line);
      return field && field[1].length === directIndent ? [field[2]] : [];
    });
    rows.push(names.length === 1 ? names[0] : undefined);
  }

  return rows;
}

function isContained(base, target) {
  const path = relative(base, target);
  return path !== '' && path !== '..' && !path.startsWith(`..${sep}`) && !isAbsolute(path);
}

export function advisorPackageErrors(root, cordisPatch) {
  const errors = [];
  const packageRoot = resolve(root, ADVISOR_PACKAGE_PATH);
  let actualPackageRoot;
  if (!existsSync(packageRoot) || !statSync(packageRoot).isDirectory()) {
    errors.push(`${ADVISOR_PACKAGE_PATH} must be a nested directory inside the package`);
  } else {
    actualPackageRoot = realpathSync(packageRoot);
    if (!isContained(realpathSync(root), actualPackageRoot))
      errors.push(`${ADVISOR_PACKAGE_PATH} resolves outside the package root`);
  }

  const rows = advisorRows(cordisPatch);
  if (rows.length !== 1 || typeof rows[0] !== 'string') {
    errors.push(`cordis.patch.yml must contain one ${ADVISOR_ROW_ID} row with one name`);
  } else {
    const rawTarget = rows[0].trim();
    const target = /^(?:"([^"]+)"|'([^']+)')$/u.exec(rawTarget)?.slice(1).find(Boolean) ?? rawTarget;
    const targetPath = resolve(root, target);

    if (!target.startsWith('./') || !isContained(root, targetPath)) {
      errors.push(`${ADVISOR_ROW_ID} name must be a relative path inside ${ADVISOR_PACKAGE_PATH}`);
    } else if (!existsSync(targetPath) || !statSync(targetPath).isFile()) {
      errors.push(`${ADVISOR_ROW_ID} target does not exist as a file: ${target}`);
    } else if (actualPackageRoot) {
      const actualTargetPath = realpathSync(targetPath);
      if (!isContained(actualPackageRoot, actualTargetPath))
        errors.push(`${ADVISOR_ROW_ID} target resolves outside ${ADVISOR_PACKAGE_PATH}`);
    }
  }

  const boundaryManifest = resolve(root, ADVISOR_PACKAGE_PATH, 'package.json');
  if (!existsSync(boundaryManifest) || !statSync(boundaryManifest).isFile()) {
    errors.push(`${ADVISOR_PACKAGE_PATH}/package.json is required for the advisor loader boundary`);
  } else {
    try {
      if (actualPackageRoot && !isContained(actualPackageRoot, realpathSync(boundaryManifest)))
        errors.push(`${ADVISOR_PACKAGE_PATH}/package.json must be contained in the advisor package`);
      const nestedManifest = JSON.parse(readFileSync(boundaryManifest, 'utf8'));
      if (Object.hasOwn(nestedManifest.dsh ?? {}, 'client'))
        errors.push(`${ADVISOR_PACKAGE_PATH}/package.json must not declare dsh.client`);
    } catch (error) {
      errors.push(`${ADVISOR_PACKAGE_PATH}/package.json is invalid: ${error.message}`);
    }
  }

  return errors;
}
