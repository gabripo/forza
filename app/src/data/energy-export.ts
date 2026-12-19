// The app's own calculations, for Forza! Coach: `npm run export-knowledge` bundles them into shared/energy.mjs,
// so Coach shows each person the same targets and meal scores as their phone.
export { computeEnergy, incompleteDays, pastTargets, planKey, targetSeries } from '../lib/energy'
export { kcalFloor, PACE_KCAL, paceKcal, PROTEIN_PER_KG, SALT_LIMIT_G, scorePlate, sodiumMg, sumItems, tuningOf, weightPlan } from '../lib/calc'
export { explainTargets, TUNING_DEFAULTS } from '../lib/targetsExplain'
export { alertHistory, RUN_FROM } from '../lib/alerts'
export { energyTrend, plannedKgPerWeek } from '../lib/energyTrend'
export { tdeeVariants, VARIANT_WINDOWS } from '../lib/tdeeVariants'
