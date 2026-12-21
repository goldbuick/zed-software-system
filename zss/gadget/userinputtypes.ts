export type UserInputMods = {
  alt: boolean
  ctrl: boolean
  shift: boolean
}

export type UserInputHandler = (mods: UserInputMods) => void

export type KeyboardInputHandler = (event: KeyboardEvent) => void

export type UserInputProps = {
  MOVE_LEFT?: UserInputHandler
  MOVE_RIGHT?: UserInputHandler
  MOVE_UP?: UserInputHandler
  MOVE_DOWN?: UserInputHandler
  SHOOT_LEFT?: UserInputHandler
  SHOOT_RIGHT?: UserInputHandler
  SHOOT_UP?: UserInputHandler
  SHOOT_DOWN?: UserInputHandler
  ACTION_OK?: UserInputHandler
  ACTION_CANCEL?: UserInputHandler
  ACTION_MENU?: UserInputHandler
  keydown?: KeyboardInputHandler
}
