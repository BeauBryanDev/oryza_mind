from __future__ import annotations

import mongomock
"""Async face over mongomock for the collection methods the app uses."""


class _Cursor:
    def __init__(self, cursor):
        self._cursor = cursor

    def sort(self, *args, **kwargs):
        self._cursor = self._cursor.sort(*args, **kwargs)
        return self

    def limit(self, n):
        self._cursor = self._cursor.limit(n)
        return self

    async def to_list(self, length=None):
        return list(self._cursor)

    def __aiter__(self):
        self._it = iter(self._cursor)
        return self

    async def __anext__(self):
        try:
            return next(self._it)
        except StopIteration:
            raise StopAsyncIteration


class _Collection:
    def __init__(self, coll):
        self._coll = coll

    def find(self, *args, **kwargs):
        return _Cursor(self._coll.find(*args, **kwargs))

    def __getattr__(self, name):
        method = getattr(self._coll, name)

        async def call(*args, **kwargs):
            return method(*args, **kwargs)

        return call


class FakeDb:
    def __init__(self, with_indexes: bool = True):
        self.sync = mongomock.MongoClient(tz_aware=True)["oryza_test"]
        if with_indexes:
            # The real §7 set, so unique keys behave as on Atlas.
            from app.db.indexes import INDEXES
            from pymongo import IndexModel
            for name, models in INDEXES.items():
                for model in models:
                    doc = dict(model.document)
                    # mongomock enforces unique on every document and ignores
                    # partialFilterExpression; Atlas does not. Drop both.
                    if "partialFilterExpression" in doc:
                        doc.pop("partialFilterExpression")
                        doc.pop("unique", None)
                    keys = list(doc.pop("key").items())
                    doc.pop("name", None)
                    self.sync[name].create_indexes([IndexModel(keys, **doc)])

    def __getattr__(self, name):
        return _Collection(self.sync[name])

    def __getitem__(self, name):
        return _Collection(self.sync[name])
