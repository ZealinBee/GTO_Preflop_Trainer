import data from '../data/starter-charts.json'
import { compileCharts } from './engine/charts'

export const charts = compileCharts(data.spots)
