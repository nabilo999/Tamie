const toLinearChannel = (channel: number) => {
  const value = channel / 255
  return value <= 0.03928 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4
}

export const getBlockTextColor = (background: string) => {
  const hex = background.trim().replace('#', '')
  const fullHex = hex.length === 3 ? hex.split('').map((part) => `${part}${part}`).join('') : hex

  if (!/^[0-9a-fA-F]{6}$/.test(fullHex)) {
    return '#ffffff'
  }

  const red = Number.parseInt(fullHex.slice(0, 2), 16)
  const green = Number.parseInt(fullHex.slice(2, 4), 16)
  const blue = Number.parseInt(fullHex.slice(4, 6), 16)
  const luminance = 0.2126 * toLinearChannel(red) + 0.7152 * toLinearChannel(green) + 0.0722 * toLinearChannel(blue)

  // The existing bright landing palette keeps its white type; this only flips very light custom colors.
  return luminance > 0.72 ? '#27313b' : '#ffffff'
}
