import type { ClientModule } from 'claude-code'

// The icon at work. It draws itself, one cell wide, by a clock of its own on the side of the terminal: neither the band nor the mod has anything to
// do while it breathes. `beat`: how long each sign stands; `still`: the one sign for whoever asked for less motion, of a Mac too, which the mod is not told
// of.
export type IconProps = { signs: string[]; still: string; beat: number; color: string }

const Icon: ClientModule<IconProps, number> = (props, surface) => {
  const { Text } = surface.elements
  if (surface.state === undefined) {
    surface.setState(0)
    let steps = 0
    surface.every(props.beat, () => {
      steps += 1
      surface.setState(steps)
    })
  }
  return (
    <Text color={props.color as 'text'} bold>
      {surface.isMotionReduced ? props.still : (props.signs[(surface.state ?? 0) % props.signs.length] ?? '')}
    </Text>
  )
}

export default Icon
