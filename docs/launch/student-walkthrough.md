# The $9 lunch

A sandwich costs $7.50 and a lemonade costs $2.50. A student pays $9. A guest pays $10. You have inherited the checkout code and been asked to raise the student discount to 15%. Where would you edit it, and how would you check that guests still pay full price?

[Watch the 48-second demo](https://raw.githubusercontent.com/Rhythm2006/Code-Canvas/32c49da173fd2d9b986315933fde595cd0d88df6/docs/launch/the-nine-dollar-lunch.mp4) · [Download CampusCafe](https://raw.githubusercontent.com/Rhythm2006/Code-Canvas/32c49da173fd2d9b986315933fde595cd0d88df6/docs/launch/CampusCafe.zip) · [Browse the eight files](../../examples/CampusCafe) · [Feature guide](feature-guide.md)

[![Watch the Code Canvas student walkthrough](lunch-cover.jpg)](https://raw.githubusercontent.com/Rhythm2006/Code-Canvas/32c49da173fd2d9b986315933fde595cd0d88df6/docs/launch/the-nine-dollar-lunch.mp4)

## Open the example

Use [Code Canvas Beta 2](../phase-9-4-qa.md#review-downloads). Unzip the example somewhere writable. Choose **Open Folder** and select the **CampusCafe** folder containing `main.mjs`. Opening a parent folder changes the paths in this exercise. If you already have the source checkout, use a copy of `examples/CampusCafe`.

Exploring the graph and using **Source answer** work offline. To run the example, install Node.js 22 or 24 and make sure the `node` command is available. There are no packages to install. Read the example before running it. **Run** executes code on your computer.

## 1 · Find the starting file

Choose **Where should I start?** or **Graph → Architecture → System**. The map suggests [main.mjs](../../examples/CampusCafe/main.mjs). Open it. It calls the same checkout function twice with the same lunch. Only the customer type changes.

Choose **Run** to check the baseline, or run `node main.mjs` in the project folder.

```text
student lunch  $9.00
guest lunch  $10.00
```

## 2 · Follow the price

Choose **Graph → Files**. The untouched sample has eight files and nine links. Hover over `checkout.mjs`. Its neighbors include the total calculation and the receipt formatter. An arrow from one file to another means the first references the second. The arrow alone cannot tell you which function changed the price.

Open **Features**, enter `checkout` and select the function in `orders/checkout.mjs` if necessary. Under **Trace from checkout to…**, enter `discount` and choose the function. Follow the two call-site links.

| Source | What to verify |
| --- | --- |
| [checkout.mjs, line 5](../../examples/CampusCafe/orders/checkout.mjs#L5) | The checkout passes both the items and the customer type into `total`. |
| [total.mjs, line 5](../../examples/CampusCafe/pricing/total.mjs#L5) | The total subtracts the result of `discount` from the subtotal. |

A static path shows what the code can call. The two receipts show what happened for these inputs.

## 3 · Check the answer against the code

In **Features**, choose **Add path to AI context**. Check the three selected files. Enter **Where is discount defined?** in the question box and click **Source answer**. Select the citation for [pricing/discount.mjs, line 1](../../examples/CampusCafe/pricing/discount.mjs#L1). No Ollama model, account or paid API is needed.

Read [lines 2–5](../../examples/CampusCafe/pricing/discount.mjs#L2-L5). Guests get zero discount. For students the function multiplies the price in cents by `0.10` and rounds to the nearest cent. On a 1,000-cent lunch that removes 100 cents. The citation locates the rule. The arithmetic explains the receipt.

## 4 · Check impact and plan the work

In **Graph → Files**, search for `pricing/discount.mjs`, press Enter and choose **Impact**. At all depths, expect two direct and two indirect dependents. Choose `main.mjs` to highlight its path through checkout and total to the discount rule. The test file also imports the rule directly.

In **Plan change**, enter `Change discount` and choose **Build plan**. Open [discount.test.mjs](../../examples/CampusCafe/tests/discount.test.mjs) to check the suggested test. It covers two discount values and two complete receipts. Choose **Review tasks**, rename the first step to *Check the 15% student rate*, add all four tasks and open the saved board. Three tasks initially have prerequisites. Mark the first done only after checking the intended change.

## 5 · Make the change on a copy

1. Run `node tests/discount.test.mjs` or open the test file and choose **Run**. Look for `All four checks passed.`
2. In [pricing/discount.mjs, line 4](../../examples/CampusCafe/pricing/discount.mjs#L4), replace `0.10` with `0.15` and save. Run the original test again. The first assertion should fail because the new discount is 150 cents and the test expects 100.
3. Confirm that 15% is the agreed requirement. In [the test](../../examples/CampusCafe/tests/discount.test.mjs#L6-L9), change the expected student discount to `150` and the expected student receipt to `'student lunch  $8.50'`. Leave both guest checks unchanged.
4. Save, rerun the four checks and run `main.mjs` again. Compare both lines.

```text
student lunch  $8.50
guest lunch  $10.00
```

For a handoff, select **Draw** and circle the rate. Export the code and sketch together, or export the highlighted impact path from **Graph**. Add a note explaining why the guest assertions stayed the same. To start again, extract a fresh copy of the example.

## Demo transcript

| Time | On screen |
| --- | --- |
| 00:00 | A sandwich and lemonade total $10. A student pays $9. |
| 00:04 | The system map suggests main.mjs and links Orders to Pricing. |
| 00:09 | Hovering over checkout.mjs highlights its neighbors. |
| 00:13 | Features traces checkout through total to discount. |
| 00:19 | Source answer finds the discount definition in the three selected files. |
| 00:25 | The editor shows a 10% student rate and an early return for other customers. |
| 00:29 | Impact traces a path back to main.mjs. |
| 00:35 | The change plan identifies a test to inspect. |
| 00:39 | Four tasks appear on the board. The first task blocks the next one. |
| 00:44 | The next exercise is to predict and verify the $8.50 student receipt. |

The video uses a scripted Linux desktop capture of the Beta 2 source build with editorial zooms, highlights, illustrated receipts and music. Its final receipt shows the expected result of the separate exercise above. The app does not edit the rate automatically.
