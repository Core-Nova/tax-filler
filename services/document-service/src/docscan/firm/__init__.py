"""Firm files (AX11): the files a firm keeps per client group, entity, year and kind.

controller -> service -> repository, with access (decisions and the access projection), model,
mapper and upload. Scoped to the firm by firm_id in every query and by row-level security.
"""
