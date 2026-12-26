import data from '../data/starter-charts.json'
import { compileCharts } from './engine/charts'
import { compileProfiles } from './engine/profiles'

export const charts = compileCharts(data.spots, data.overrides)
export const profiles = compileProfiles(data.profiles)

/** Saved with every answer, so old answers stay tied to the ranges they were graded with. */
export const CHART_SET = data.version
