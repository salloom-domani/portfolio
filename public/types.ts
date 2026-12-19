import type { catalog } from './catalog.ts'
import type { actions, extras, motions, triggers } from './model.ts'
import type { kinds, fonts } from './drawing.ts'
import type { planes } from './grid.ts'

export type Point = [number, number]
export type Box = { x: number; y: number; w: number; h: number; angle: number }
export type Art = keyof typeof catalog | keyof typeof extras | 'drawing'
export type Kind = keyof typeof kinds
export type Palette = Record<string, string>
export interface Shape extends Box {
  kind: Kind
  name: string
  locked: boolean
  hidden: boolean
  flip: boolean
  opacity: number
  radius: number
  fill: string
  stroke: string
  weight: number
  font: keyof typeof fonts
  bold: boolean
  text: string
  points: Point[]
  path: string
  box: [number, number, number, number]
  channel: string
}
export interface Drawing {
  w: number
  h: number
  parts: Shape[]
}
export interface Placement {
  plane: keyof typeof planes
  solid: boolean
  span: number
  depth: number
  cutouts: number[]
}
export interface Design extends Placement {
  name: string
  drawing: Drawing
}
export interface Template extends Design {
  id: string
}
export interface Layer extends Box, Placement {
  id: string
  art: Art
  name: string
  hidden: boolean
  locked: boolean
  drawing: Drawing | null
  colors: Palette
  opacity: number
  sortOffset: number
  flip: boolean
  image: string
  radius: number
  text: string
  detail: string
  fontSize: number
  label: string
  labelX: number
  labelY: number
  labelSize: number
  info: string
  question: string
  keywords: string
  url: string
  target: string
  action: keyof typeof actions
  motion: keyof typeof motions
  trigger: keyof typeof triggers
  duration: number
  amount: number
}
export interface Room {
  schemaVersion: 1
  title: string
  subtitle: string
  greeting: string
  fallback: string
  theme: number
  accent: string
  floor: string
  grid: string
  gridSize: number
  platforms?: { visible: boolean; drawing: Drawing | null }
  speed: number
  intro: boolean
  objects: Layer[]
  designs: Template[]
}
export type Scene = Omit<Room, 'designs'>
