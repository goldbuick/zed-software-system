---
title: Your first object
description: Write ZSS code for a lamp, a switch, and a talking character, using stats, labels, flags, messages, `scroll` text, and links.
---

Objects are the parts of a board that think — each one runs a <Tooltip tip="The per-element script runner: compiled ZSS, stats, #commands, and messages." headline="chip" href="/glossary#chip">chip</Tooltip>. In this guide you write three of them: a lamp you can light, a switch that lights it from across the room, and a character who talks and offers choices. It assumes you have finished [Your first board](/guides/first-board) and still have **Quick Start Kit** open, with the rooms you built.

## Make the lamp

1. **Create the page**

    Press `@`, type `lamp`, and press Enter. The makeit <Tooltip tip="An in-world text panel for help, lists, and hyperlinks." headline="scroll" href="/glossary#scroll">scroll</Tooltip> opens with a create link for each page type. Select **create object @lamp**. The code editor opens with one line: `@lamp`.

2. **Write the code**

    Replace the contents with:

    ```text
    @lamp
    @char 15
    @color brown
    #end
    :touch
    #if lit do
     The lamp is already lit.
    #else do
     #set lit 1
     #color yellow
     $toast the lamp is lit
    #done
    ```

3. **Close the code editor and place the lamp**

    Press `esc`. Then put a lamp next to you:

    ```text
    #put east lamp
    ```

4. **Try it**

    Walk into the lamp. It turns yellow and a <Tooltip tip="A short pop-up message ($toast ...)." headline="toast" href="/glossary#toast">toast</Tooltip> pops up. Walk into it again and a <Tooltip tip="One line of text at the bottom of the view." headline="ticker" href="/glossary#ticker">ticker</Tooltip> says it is already lit.

Here is what each part does:

| Line | Meaning |
|------|---------|
| `@lamp` | The first line names the object. `#put east lamp` uses this name. |
| `@char 15` / `@color brown` | **Stats**: how the object looks. `15` is a character code (a sun shape). |
| `#end` | Stop. The object waits here until something happens. |
| `:touch` | A **label**. Code here runs when a player walks into the object. Terrain codepages can also define `:touch` (sync once-shot; good for clear/message/`#die`, not `#go`/`#walk`). |
| `#if lit do` ... `#else do` ... `#done` | Branch on a **flag**. A flag nobody has set counts as false. |
| `#set lit 1` | Set the flag so the next touch takes the other branch. |
| `#color yellow` | Change the object's own color. |
| `$toast ...` | Show a short `toast`. `$ticker ...` shows a `ticker` at the bottom instead. |
| `The lamp is already lit.` | A plain text line. One line is shown as a `ticker`. Two or more lines open a `scroll`. |

:::note
Indenting the lines inside `do` ... `#done` with a space is optional. It just makes the branches easier to read.
:::

**You'll know it worked when** a brown sun-shaped lamp sits one cell east of you, the first touch turns it yellow with a `toast`, and the second touch shows a `ticker`.

## Send it a message

Labels are not only for touch. Any label is a message the object can receive. Run `@lamp`, select **edit @object lamp**, and add an `#end` and a `:light` label at the bottom:

```text
@lamp
@char 15
@color brown
#end
:touch
#if lit do
 The lamp is already lit.
#else do
 #set lit 1
 #color yellow
 $toast the lamp is lit
#done
#end
:light
#set lit 1
#color yellow
$toast the lamp is lit
```

:::warning
Code runs straight down past labels. Without the `#end` after `#done`, every touch would also run the `:light` code below it. End each label's code with `#end` (or `#die`).
:::

Close the `code editor`, open the `cli` with `#`, and run:

```text
lamp:light
```

`lamp:light` means send the `light` <Tooltip tip="name:label from the CLI, or #name:label from code, runs that label on matching elements." headline="message" href="/glossary#message">message</Tooltip> to every element named `lamp`. The lamp lights up without you touching it. This is the same message format objects use to talk to each other.

**You'll know it worked when** the lamp turns yellow and a `toast` pops up without you walking into it.

## Make a switch

Now make an object that lights the lamp from somewhere else on the board.

1. **Create it**

    Press `@`, type `switch`, and press Enter. On the `makeit scroll`, select **create object @switch**.

2. **Write the code**

    ```text
    @switch
    @char 254
    @color ltgray
    #end
    :touch
    #lamp:light
    #color green
    #bgplay tceg
    ```

3. **Place it away from the lamp**

    Walk a few cells away from the lamp, then run `#put north switch`. Walk into the switch.

`#lamp:light` does from code what you typed into the `cli`. `#bgplay tceg` plays a short sound effect: `t` sets a note length, and `c e g` are the notes. For music and sound, see [the synth docs](/synth).

**You'll know it worked when** walking into the switch turns it green, plays a short chime, and lights the lamp.

## Make a character that talks

`scroll` text can include **links**. A link line starts with `!`. It names a label to run, then a `;`, then the text the player sees.

1. **Create it**

    Press `@`, type `oracle`, and press Enter. On the `makeit scroll`, select **create object @oracle**.

2. **Write the code**

    ```text
    @oracle
    @char 2
    @color cyan
    #end
    :touch
    Welcome, traveler.
    Shall I light the lamp for you?
    !yes;Yes, please
    !no;No, thanks
    #end
    :yes
    #lamp:light
    #end
    :no
    Suit yourself.
    #end
    ```

3. **Place it and talk**

    Run `#put west oracle`. Touch the oracle and pick a choice. **Yes** runs `:yes`, which sends the lamp a message. **No** runs `:no`, which is one line, so it shows as a `ticker`.

One line of text is a `ticker`. Two or more lines are a `scroll`.

**You'll know it worked when** touching the oracle opens a `scroll` with **Yes, please** and **No, thanks**. **Yes** lights the lamp. **No** shows a `ticker`.

## Remove things with #die

`#die` removes the object that runs it. Use it for one-time items, like a gem that should vanish when picked up.

1. **Create it**

    Press `@`, type `gem`, and press Enter. On the `makeit scroll`, select **create object @gem**.

2. **Write the code**

    ```text
    @gem
    @char 4
    @color purple
    #end
    :touch
    #give gems
    $ticker you found a gem
    #bgplay t+c+e+g
    #die
    ```

3. **Place it and pick it up**

    Run `#put south gem`. Walk into the gem. `#give gems` adds one gem, a `ticker` shows at the bottom, and `#die` removes the gem.

**ZZT Tool Kit** includes `key` and `door` pages that use this same pattern. The key sets a flag such as `bluekey` and calls `#die`. The door checks that flag with `#if`, clears it with `#clear`, and calls `#die` to open. Load that kit when you want to read them, then run `@key` and select **edit @object key**. `@door` works the same way.

**You'll know it worked when** walking into the gem shows a `ticker` that says you found a gem, and the gem is gone.

## Fix mistakes

- If the code has a syntax error, the error is reported as you type. Fix it before testing.
- If nothing happens on touch, check that the first line (`@lamp`) matches the name you used in `#put` and `#lamp:light`.
- `#pages` lists every page. Select one to open it. Run `#trash` to delete a page you no longer want.

## What you learned

- Type a name such as `@lamp` and pick **create object @lamp** on the `makeit scroll`. Reopen the page with `@lamp` and **edit @object lamp**. `#put` places it on the board.
- `@` stats set how an object looks. `:labels` are where code starts. `#end` waits, and it stops code from running into the next label.
- `:touch` runs when a player walks into the object. Any other label is a message, sent with `name:label` from the `cli` or with `#name:label` from code.
- `#set`, `#if ... do`, `#else do`, and `#done` branch on a flag. `#give gems` adds one gem.
- `$toast` is a pop-up. One line of text is a `ticker`. `$ticker` shows that line at the bottom. Two or more lines open a `scroll`. `!label;text` lines are choices in that `scroll`.
- `#die` removes the object that runs it.

For the full command list, see [Firmware commands](/firmware#all-commands).
