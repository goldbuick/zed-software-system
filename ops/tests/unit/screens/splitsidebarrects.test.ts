import { buildsplitsidebarrects } from 'zss/screens/screenui/splitsidebarrects'

describe('buildsplitsidebarrects', () => {
  const login = 'pid_host'
  const local1 = `${login}local1`

  it('splits height evenly and truncates text', () => {
    const rects = buildsplitsidebarrects(
      { x: 40, y: 0, width: 20, height: 10 },
      [login, local1],
      {
        [login]: ['a', 'b', 'c', 'd', 'e', 'f'],
        [local1]: ['1', '2', '3', '4', '5', '6', '7'],
      },
      login,
    )
    expect(rects).toHaveLength(2)
    expect(rects[0].height).toBe(5)
    expect(rects[1].height).toBe(5)
    expect(rects[0].y).toBe(0)
    expect(rects[1].y).toBe(5)
    expect(rects[0].text).toEqual(['a', 'b', 'c', 'd', 'e'])
    expect(rects[1].text).toEqual(['1', '2', '3', '4', '5'])
    expect(rects[0].name).toBe('sidebar-local0')
    expect(rects[1].name).toBe('sidebar-local1')
    expect(rects[0].player).toBe(login)
    expect(rects[1].player).toBe(local1)
  })

  it('gives remainder rows to the last panel', () => {
    const rects = buildsplitsidebarrects(
      { x: 0, y: 2, width: 20, height: 11 },
      [login, local1, `${login}local2`],
      {
        [login]: ['a'],
        [local1]: ['b'],
        [`${login}local2`]: ['c', 'd', 'e', 'f'],
      },
      login,
    )
    expect(rects.map((r) => r.height)).toEqual([3, 3, 5])
    expect(rects[2].text).toEqual(['c', 'd', 'e', 'f'])
  })
})
