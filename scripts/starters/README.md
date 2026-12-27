# Three ways to explore SafeSG

Extract the whole ZIP. Open a terminal in the extracted folder. Use Python 3.8 or later. No installation of additional packages, network access or API key is needed. Each command prints JSON. To save a result, append ` > result.json` to the command.

- `python3 study.py timing` measures the interval from recorded discovery to first public disclosure. Check the denominator, the missing IDs and any reversed pairs before interpreting the median. Zero days counts. This cannot establish when an individual received a warning.
- `python3 study.py suppliers` groups named providers by exact spelling. Trace each service to its public source before drawing a connection. Two organisations using the same provider may have experienced separate incidents.
- `python3 study.py coverage` counts listing routes by sector. The mix reflects SafeSG's selection and the availability of sources. There is no denominator for all attacks or organisations in each sector.

Keep the original archive. The included incidents.json and suppliers.json are snapshots of /api/v1/ resources. discovery.json contains the discovered field by incident ID from the same edition. Each incidents.json row includes an edition_record link. Match by ID, preserve unknowns, and report any changes to the analysis.

Credit SafeSG contributors and identify the edition shown in your output. Code uses the MIT licence and original SafeSG data uses CC BY 4.0. Third-party sources retain their own terms.

Share public methods and results at https://breaches.01-digital.com/contribute or email hello@01-digital.com. Do not send personal records, secrets or exploit details.
