from django.contrib import admin

from apps.books.models import BookClass, BookEditRequest, BookSetEntry

admin.site.register(BookClass)
admin.site.register(BookSetEntry)
admin.site.register(BookEditRequest)
