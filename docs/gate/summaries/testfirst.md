1. What: the gate remembers tests that failed before their code. Why: a test that never failed may prove nothing. Where: gate prove. How: failures of functions not built yet are noted in the registry.
2. What: a test never seen failing is reported. Why: code written before its test would pass unnoticed. Where: gate set built and gate done. How: rule test.first, a warning until a project blocks it.
3. What: skipped, missing and unfilled stub tests do not count. Why: they fail without testing anything. Where: the result parsers and testfirst.mjs. How: skipped tests get their own list; stubs are recognised by their text.
4. What: a stated reason clears the report. Why: some code existed before the gate. Where: gate spec. How: nofail="<why>" is kept with the function.
