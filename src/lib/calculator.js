const fs = require('fs');
const path = require('path');

const RATES_PATH = path.join(__dirname, '..', '..', 'data', 'calculator-rates.json');

let cachedRates = null;

function getCalculatorRates() {
  if (!cachedRates) {
    cachedRates = JSON.parse(fs.readFileSync(RATES_PATH, 'utf8'));
  }
  return cachedRates;
}

/** Safe embedding of rates inside inline &lt;script&gt; */
function serializeRatesForScript() {
  return JSON.stringify(getCalculatorRates()).replace(/</g, '\\u003c');
}

function formatRatesUpdatedDa(isoDate) {
  if (!isoDate) return '';
  const [y, m, d] = isoDate.split('-').map(Number);
  if (!y || !m || !d) return isoDate;
  return `${d}. ${['januar', 'februar', 'marts', 'april', 'maj', 'juni', 'juli', 'august', 'september', 'oktober', 'november', 'december'][m - 1]} ${y}`;
}

function clampNumber(value, min, max) {
  const n = Number(value);
  if (!Number.isFinite(n)) return min;
  return Math.min(max, Math.max(min, n));
}

function findCoatScenario(wood, scenarioId) {
  const list = wood.coatScenarios || [];
  return (
    list.find((s) => s.id === scenarioId) ||
    list.find((s) => s.default) ||
    list[0] || { faces: 1, coatsPerFace: 2, label: '' }
  );
}

function suggestRetailBottleLiters(litersNeeded, bottleSizes) {
  const sizes = [...(bottleSizes || [0.75, 2.5])].sort((a, b) => a - b);
  const match = sizes.find((s) => s >= litersNeeded);
  if (match) return match;
  const largest = sizes[sizes.length - 1] || 2.5;
  return Math.ceil(litersNeeded / largest) * largest;
}

/**
 * Wood / countertop material calculator (single source of truth for server + client).
 * @param {object} input
 * @param {number} input.lengthCm
 * @param {number} input.widthCm
 * @param {number} input.thicknessMm
 * @param {number} input.densityKgM3
 * @param {string} input.scenarioId
 * @param {object} wood - rates.wood block
 */
function computeWoodMetrics(input, wood) {
  const limits = wood.limits;
  const rawLength = Number(input.lengthCm);
  const rawWidth = Number(input.widthCm);
  const rawThick = Number(input.thicknessMm);
  const validDimensions =
    Number.isFinite(rawLength) &&
    rawLength > 0 &&
    Number.isFinite(rawWidth) &&
    rawWidth > 0 &&
    Number.isFinite(rawThick) &&
    rawThick > 0;

  const inLimit = (n, lim) => Number.isFinite(n) && n >= lim.min && n <= lim.max;
  const inRange =
    inLimit(rawLength, limits.lengthCm) &&
    inLimit(rawWidth, limits.widthCm) &&
    inLimit(rawThick, limits.thicknessMm);
  const lengthCm = inRange ? rawLength : clampNumber(input.lengthCm, limits.lengthCm.min, limits.lengthCm.max);
  const widthCm = inRange ? rawWidth : clampNumber(input.widthCm, limits.widthCm.min, limits.widthCm.max);
  const thicknessMm = inRange ? rawThick : clampNumber(input.thicknessMm, limits.thicknessMm.min, limits.thicknessMm.max);
  const densityKgM3 = clampNumber(input.densityKgM3, 400, 900);

  const lengthM = lengthCm / 100;
  const widthM = widthCm / 100;
  const thicknessM = thicknessMm / 1000;

  const usable = validDimensions && inRange;
  const areaM2 = usable ? lengthM * widthM : 0;
  const volumeM3 = usable ? areaM2 * thicknessM : 0;
  const weightKg = usable ? volumeM3 * densityKgM3 : 0;

  const scenario = findCoatScenario(wood, input.scenarioId);
  const faces = scenario.faces || 1;
  const coatsPerFace = scenario.coatsPerFace || 2;
  const totalCoatApplications = faces * coatsPerFace;
  const treatedFaceAreaM2 = usable ? areaM2 * faces : 0;
  const totalM2PerCoatLayer = treatedFaceAreaM2;
  const totalM2Coat = usable ? areaM2 * totalCoatApplications : 0;

  const coverage = wood.oilCoverageM2PerLiterPerCoat || 10;
  const waste = wood.wasteFactorOil || 1;
  const oilLitersRaw = usable ? (totalM2Coat / coverage) * waste : 0;
  const oilLiters = usable
    ? Math.max(wood.minOilLiters || 0.25, oilLitersRaw)
    : 0;
  const suggestedBottleLiters = usable
    ? suggestRetailBottleLiters(oilLiters, wood.retailBottleLiters)
    : 0;

  return {
    lengthCm,
    widthCm,
    thicknessMm,
    densityKgM3,
    scenario,
    areaM2,
    volumeM3,
    weightKg,
    treatedFaceAreaM2,
    totalCoatApplications,
    totalM2PerCoatLayer,
    totalM2Coat,
    oilLiters,
    oilLitersRaw,
    suggestedBottleLiters,
    validDimensions: usable,
  };
}

/** Inline &lt;script&gt; bundle (wood calculator only). */
function getWoodCalcScriptFunctions() {
  return [
    clampNumber.toString(),
    findCoatScenario.toString(),
    suggestRetailBottleLiters.toString(),
    computeWoodMetrics.toString(),
  ].join('\n');
}

function roundDkk100(amount) {
  return Math.round(amount / 100) * 100;
}

function getFurnitureProjectMeta(furniture, type) {
  return furniture.projectTypes[type] || furniture.projectTypes.skab;
}

function furnitureDimsValid(type, rawA, rawB) {
  if (!Number.isFinite(rawA) || rawA <= 0) return false;
  if (type === 'koekken') return true;
  return Number.isFinite(rawB) && rawB > 0;
}

function computeFurnitureBasis(type, dimAcm, dimBcm, furniture, validDimensions) {
  const meta = getFurnitureProjectMeta(furniture, type);
  if (!validDimensions) {
    return {
      meta,
      mode: type === 'koekken' ? 'lm' : type === 'bord' ? 'top' : 'front',
      dimAcm: clampNumber(dimAcm, meta.limits.dimA.min, meta.limits.dimA.max),
      dimBcm: clampNumber(dimBcm, meta.limits.dimB.min, meta.limits.dimB.max),
      basisValue: 0,
      basisUnit: type === 'koekken' ? 'lm' : 'm²',
      basisLabel: type === 'koekken' ? 'Løbende meter' : type === 'bord' ? 'Bordpladeareal' : 'Frontareal',
      rawBaseExVat: 0,
      installBasis: 0,
    };
  }

  const a = clampNumber(dimAcm, meta.limits.dimA.min, meta.limits.dimA.max);
  const b = clampNumber(dimBcm, meta.limits.dimB.min, meta.limits.dimB.max);

  if (type === 'koekken') {
    const lm = a / 100;
    const effectiveLm = Math.max(furniture.minLinearMeters.koekken, lm);
    return {
      meta,
      mode: 'lm',
      dimAcm: a,
      dimBcm: b,
      basisValue: effectiveLm,
      basisUnit: 'lm',
      basisLabel: 'Løbende meter',
      rawBaseExVat: effectiveLm * furniture.basePerLinearMeter.koekken,
      installBasis: effectiveLm,
    };
  }

  if (type === 'bord') {
    const area = (a / 100) * (b / 100);
    const effectiveArea = Math.max(furniture.minTopAreaM2.bord, area);
    return {
      meta,
      mode: 'top',
      dimAcm: a,
      dimBcm: b,
      basisValue: effectiveArea,
      basisUnit: 'm²',
      basisLabel: 'Bordpladeareal',
      rawBaseExVat: effectiveArea * furniture.basePerTopM2.bord,
      installBasis: effectiveArea,
    };
  }

  const area = (a / 100) * (b / 100);
  const minA = furniture.minFrontAreaM2[type];
  const effectiveArea = Math.max(minA, area);
  return {
    meta,
    mode: 'front',
    dimAcm: a,
    dimBcm: b,
    basisValue: effectiveArea,
    basisUnit: 'm²',
    basisLabel: 'Frontareal',
    rawBaseExVat: effectiveArea * furniture.basePerFrontM2[type],
    installBasis: effectiveArea,
  };
}

/**
 * Furniture / snedker price estimate (excl. binding quote).
 */
function computeFurnitureMetrics(input, furniture) {
  const type = input.projectType || 'skab';
  const rawA = Number(input.dimAcm);
  const rawB = Number(input.dimBcm);
  const metaForRange = getFurnitureProjectMeta(furniture, type);
  const aMissing = !Number.isFinite(rawA) || rawA <= 0;
  const bMissing = !Number.isFinite(rawB) || rawB <= 0;
  const aOk =
    !aMissing &&
    rawA >= metaForRange.limits.dimA.min &&
    rawA <= metaForRange.limits.dimA.max;
  const bOk =
    !bMissing &&
    rawB >= metaForRange.limits.dimB.min &&
    rawB <= metaForRange.limits.dimB.max;
  const validDimensions = aOk && bOk;

  const basis = computeFurnitureBasis(type, rawA, rawB, furniture, validDimensions);
  const matMult = Number(input.materialMultiplier) || 1;
  const finMult = Number(input.finishMultiplier) || 1;
  const compMult = Number(input.complexityMultiplier) || 1;
  const regionMult = Number(input.regionMultiplier) || 1;
  const includeInstall = Boolean(input.includeInstall);

  const warnings = [];
  if (aMissing || bMissing) {
    warnings.push('Angiv gyldige mål for at få et prisoverslag.');
  } else if (!validDimensions) {
    warnings.push(
      `Mål skal ligge inden for intervallet: ${metaForRange.labelA} ${metaForRange.limits.dimA.min}–${metaForRange.limits.dimA.max} cm, ${metaForRange.labelB} ${metaForRange.limits.dimB.min}–${metaForRange.limits.dimB.max} cm.`
    );
  }
  if (validDimensions && basis.meta.warnIfBAbove && rawB > basis.meta.warnIfBAbove) {
    warnings.push(basis.meta.warnIfBMessage);
  }

  if (!validDimensions) {
    return {
      projectType: type,
      validDimensions: false,
      warnings,
      ...basis,
      materialExVat: 0,
      laborExVat: 0,
      installExVat: 0,
      subTotalExVat: 0,
      vat: 0,
      totalInclVat: 0,
      lowInclVat: 0,
      highInclVat: 0,
      midInclVat: 0,
      regionMultiplier: regionMult,
      includeInstall,
    };
  }

  let materialExVat = basis.rawBaseExVat * furniture.materialShare * matMult;
  let laborExVat = basis.rawBaseExVat * furniture.laborShare * finMult * compMult;
  let installExVat = 0;
  if (includeInstall) {
    installExVat =
      furniture.install.baseExVat +
      (basis.mode === 'lm'
        ? basis.installBasis * furniture.install.perLinearMeterExVat
        : basis.installBasis * furniture.install.perFrontM2ExVat);
    installExVat *= regionMult;
  }
  laborExVat *= regionMult;

  const subTotalExVat = materialExVat + laborExVat + installExVat;
  const vat = subTotalExVat * furniture.vatRate;
  const totalInclVat = subTotalExVat + vat;
  const lowInclVat = roundDkk100(totalInclVat * furniture.rangeLow);
  const highInclVat = roundDkk100(totalInclVat * furniture.rangeHigh);
  const midInclVat = roundDkk100(totalInclVat);

  return {
    projectType: type,
    validDimensions: true,
    warnings,
    ...basis,
    materialExVat: roundDkk100(materialExVat),
    laborExVat: roundDkk100(laborExVat),
    installExVat: roundDkk100(installExVat),
    subTotalExVat: roundDkk100(subTotalExVat),
    vat: roundDkk100(vat),
    totalInclVat: midInclVat,
    lowInclVat,
    highInclVat,
    midInclVat,
    regionMultiplier: regionMult,
    includeInstall,
  };
}

function getFurnitureCalcScriptFunctions() {
  return [
    clampNumber.toString(),
    roundDkk100.toString(),
    getFurnitureProjectMeta.toString(),
    furnitureDimsValid.toString(),
    computeFurnitureBasis.toString(),
    computeFurnitureMetrics.toString(),
  ].join('\n');
}

module.exports = {
  getCalculatorRates,
  serializeRatesForScript,
  formatRatesUpdatedDa,
  computeWoodMetrics,
  computeFurnitureMetrics,
  getWoodCalcScriptFunctions,
  getFurnitureCalcScriptFunctions,
};