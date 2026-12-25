import data from '../data/starter-charts.json'
import { compileCharts } from './engine/charts'

export const charts = compileCharts(data.spots)

/** Saved with every answer, so old answers stay tied to the ranges they were graded with. */
export const CHART_SET = data.version
