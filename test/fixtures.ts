import data from '../data/starter-charts.json'
import { compileCharts } from '../src/engine/charts'

export { data }
export const charts = compileCharts(data.spots)
