import data from '../data/starter-charts.json'
import { compileCharts } from '../src/engine/charts'
import { compileProfiles } from '../src/engine/profiles'

export { data }
export const charts = compileCharts(data.spots, data.overrides)
export const profiles = compileProfiles(data.profiles)
