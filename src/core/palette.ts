/** Master bead palette. Index order is part of the level format: append only. */
export interface BeadColor { name: string; hex: string; mark: string }

export const BEADS: BeadColor[] = [
  { name: 'Cherry', hex: '#E5383B', mark: '●' },
  { name: 'Tangerine', hex: '#FF8A1F', mark: '▲' },
  { name: 'Butter', hex: '#FFD23F', mark: '■' },
  { name: 'Lime', hex: '#8FD13F', mark: '◆' },
  { name: 'Fern', hex: '#2F9E54', mark: '✚' },
  { name: 'Lagoon', hex: '#1FB8A6', mark: '★' },
  { name: 'Sky', hex: '#7CCBF7', mark: '○' },
  { name: 'Azure', hex: '#2F7DE1', mark: '△' },
  { name: 'Navy', hex: '#29367D', mark: '□' },
  { name: 'Grape', hex: '#8447D6', mark: '◇' },
  { name: 'Lilac', hex: '#C6A6F5', mark: '✖' },
  { name: 'Bubblegum', hex: '#FF8FC0', mark: '♥' },
  { name: 'Magenta', hex: '#D6277F', mark: '♣' },
  { name: 'Cocoa', hex: '#8A4F2D', mark: '♠' },
  { name: 'Sand', hex: '#EBC79A', mark: '☾' },
  { name: 'Snow', hex: '#FBFBFF', mark: '✿' },
  { name: 'Fog', hex: '#A9B2C3', mark: '☀' },
  { name: 'Coal', hex: '#363A4C', mark: '✦' },
  { name: 'Mint', hex: '#BDEFD0', mark: '♪' },
  { name: 'Peach', hex: '#FFC6B0', mark: '◐' },
];
