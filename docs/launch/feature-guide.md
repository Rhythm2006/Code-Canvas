# Code Canvas field guide

Use a copy of [CampusCafe](https://raw.githubusercontent.com/Rhythm2006/Code-Canvas/32c49da173fd2d9b986315933fde595cd0d88df6/docs/launch/CampusCafe.zip) to try each workflow. The examples assume the original 10% rate. Save before scanning. If you have added notes or tasks, counts and highlights can differ from the original example.

## Understand an unfamiliar project

| What you want to know | Try this | Check the result |
| --- | --- | --- |
| Where does the program begin? | Choose **Where should I start?** or **Graph → Architecture → System**. Open the proposed entry. | Read both calls in `main.mjs`. A suggested start is a hypothesis. On a library, distinguish the public API from a command-line launcher. |
| Which areas work together? | Select **Orders** and inspect the arrow to **Pricing**. Choose a file pair. Toggle **Include support files**. | Follow the import from checkout to total. Tests and notes can be hidden in the first view. |
| What is shared across the project? | Open **Overview**. Review starting files, most referenced files and dependency cycles. | Open an importer to verify reuse. A cycle means the files can reach one another. It does not prove an execution loop. |
| Which files are near checkout? | In **Files**, hover, search for `orders/checkout.mjs`, press Enter and choose **Focus**. Compare **Outgoing** and **Backlinks**. | Outgoing links include the formatter. Backlinks include the caller and the lunch note. Return to **All files**. |
| Why are two files connected? | Select the line from total to discount and open the recorded import. Expand symbols and choose **Connections & notes** for the declaration. | Verify the source statement and line. In other projects, check alias evidence, re-exports and any warning about a TypeScript sibling. Type-only links do not establish runtime impact. |
| How is a feature calculated? | Open **Features**, search for `checkout`, filter reachable targets to `discount`, then follow the call-site links. | Check the two uses on line 5 of their respective files. Static paths can miss callbacks or branches. Run the example to observe actual outputs. |
| Which files could break? | Select `pricing/discount.mjs` in **Files** and open **Impact**. Switch between one level and all depths. Select `main.mjs`. | The test and total import the rule directly. The entry file depends on it indirectly. Notes and manual links stay out of this calculation. |

### Make a large map readable

Drag the background to pan, scroll at the point of interest to zoom and use **Fit** to recenter. Dragging a file pins it. **Auto layout** clears pins. Use **Graph settings** to enable arrows or file-type colors and hide isolated files. Select a connection with Tab and Enter when overlapping lines make clicking difficult. **Export graph PNG** captures the visible view.

The file map shows pages of 160 nodes and can limit visible lines. Search across pages, focus a file or follow the inspector links. On a partial scan, inspect warnings, expand the scan if offered or open a smaller package. **Refresh** after external changes. [Scan limits and supported syntax](../../README.md#what-gets-connected-automatically) explain why some dependencies are absent. A missing edge is never enough evidence to delete code.

## Keep your explanation with the project

| Use case | Steps | Expected outcome |
| --- | --- | --- |
| Save an architecture for a presentation | In **Architecture → Folders & groups**, expand a folder. Create a group containing the rule and its test. Save a layout called *Discount review* under **Layouts**. | Reopen the layout to recover the view. Each file can belong to one custom group. Group membership is shared across layouts. |
| Leave a reading trail | Open **Files → Add file note** on the rule or use **Expand symbols → Connections & notes → Add symbol note**. Explain the guest exception. | Follow the generated wiki link in the Markdown note back to the declaration. For another example, open [lunch.md](../../examples/CampusCafe/notes/lunch.md). |
| Show a relationship missing from code | Use **Add connection** to link the lunch note directly to the receipt formatter. | A dashed manual line appears. Remove it with **×** when the explanation changes. Source imports are updated by editing the files. |
| Teach the design | Open **File board**, **Sketch symbol** or **Overview → Project board**. Choose **Map related files** and add a note or group. Draw an arrow and a sticky explaining the price in cents. | Code cards open their files. Dashed links follow the graph, solid arrows belong to the sketch. **Save board** and **Export PNG** preserve the explanation. Use **Drawing library → Relink** after an external rename. |
| Annotate one line | Open the rule in **Code**, switch to **Draw** with Shift+Tab, circle the rate and export. | Share code plus drawing as PNG, or just the drawing as PNG or SVG. Overlays stay anchored to the viewport, so check alignment after scrolling. |

## Ask a question without a paid API

1. In **Features**, add the path to **AI context**. Alternatively, select files or Markdown notes from **Graph → AI context**. Choose up to 12. Use **Focus here** to put the important file first.
2. Choose **Explain connections**, **Review a change** or **Plan tests**. For a lookup, ask *Where is discount defined?* and choose **Source answer**. This searches saved evidence locally. Open the citation to verify it. If a result is unclear, narrow the selection or name a specific file.
3. For a literal like the rate, opt into **Excerpt** on the relevant file. Recheck the preview. The default includes paths, symbols and relationships. Excerpts add code. Neither the filter nor a short selection guarantees that secrets have been removed.
4. **Copy preview** and **Save Markdown** let you hand off reviewed evidence. The clipboard and exported files may be visible to other software. Review them before sharing.
5. **Optional**. Run a trusted local Ollama installation with a downloaded text model. Choose **Find Ollama models → Ask Ollama**, inspect the preview, then **Send preview** only if appropriate. **Stop** cancels the request. Keep **Limit Ollama to cited facts or Unknown** enabled for fact selection. Free-form output can contain unsupported claims. Check every reference and use logs for runtime questions. [Model behavior and privacy](../../README.md#prepare-ai-context-from-a-selection)

## Plan, implement and hand off

| Use case | What to do | What to verify |
| --- | --- | --- |
| Scope a change | In **Plan change**, build `Change discount`. Inspect the starting point, file arrows, possible calls and suggested test. **Preview AI context** to review this plan separately. | Read the assertions before relying on a test. Editing a draft does not change the source. Rebuilding the plan resets the unsaved checklist. |
| Split the work | Choose **Review tasks**, edit titles and uncheck unwanted steps. Add selected tasks to the board. For a single action, use **+ Add task** from a file. | Check linked files, priority and prerequisites. A saved task is a record of work someone still needs to do. |
| Check blockers | Use **Tasks → Ready** to find an unblocked card. In **Task map**, follow a solid arrow to a prerequisite or a dashed line to a file. Change status with the card menu or drag it. | A blocked card cannot move to Done until prerequisites are complete. A ring on a file indicates linked work. |
| Edit and execute | Use **Explorer** to create a file, F2 to rename and tabs to compare it with the old one. **Save all** before switching projects. **Run** executes the active file in the terminal. | Check the detected toolchain. Type into the terminal for interactive programs. Review unfamiliar code before running. **Stop** sends Ctrl+C. The app shares one terminal session. |
| Resume safely | Save, quit and reopen the project from **Recent**. Back up the project and its hidden `.sketch` folder. | Verify the active tab and saved drawings. After an interruption, compare any **Recovery copy** with the original before restoring changes. [Recovery steps](../../README.md#recovering-a-save) |

For keyboard shortcuts, build requirements, storage locations and supported languages, see the [full reference](../../README.md#keyboard-shortcuts). The [Beta 2 QA report](../phase-9-4-qa.md) separates tested cases from known gaps.
