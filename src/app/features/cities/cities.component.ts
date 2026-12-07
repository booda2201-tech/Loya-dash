import { Component, OnInit } from '@angular/core';
import { pageMetaFor } from '../../core/config/navigation';
import { apiMessage } from '../../core/api/loya';
import { City, PageMeta } from '../../core/models';
import { AuthService } from '../../core/services/auth.service';
import { CitiesService } from '../../core/services/cities.service';

@Component({
  selector: 'app-cities',
  templateUrl: './cities.component.html',
  styleUrls: ['./cities.component.scss'],
})
export class CitiesComponent implements OnInit {
  cities: City[] = [];
  nameAr = '';
  nameEn = '';
  editingId: string | null = null;
  pendingId = '';
  busy = false;
  error = '';
  meta: PageMeta = pageMetaFor('/cities', 'admin');

  constructor(
    readonly auth: AuthService,
    private readonly citiesApi: CitiesService,
  ) {}

  ngOnInit(): void {
    this.meta = pageMetaFor('/cities', this.auth.user?.role ?? null);
    this.reload();
  }

  get editing(): boolean {
    return !!this.editingId;
  }

  edit(city: City): void {
    this.editingId = city.id;
    this.nameAr = city.nameAr;
    this.nameEn = city.name;
    this.error = '';
    this.pendingId = '';
  }

  cancel(): void {
    this.editingId = null;
    this.nameAr = '';
    this.nameEn = '';
    this.error = '';
    this.pendingId = '';
  }

  save(): void {
    const nameAr = this.nameAr.trim();
    const nameEn = this.nameEn.trim();
    if (!nameAr || !nameEn) {
      this.error = 'الاسم بالعربي والإنجليزي مطلوب.';
      return;
    }

    this.busy = true;
    this.error = '';
    const request = this.editingId
      ? this.citiesApi.update(this.editingId, { nameAr, name: nameEn })
      : this.citiesApi.create({ nameAr, name: nameEn });

    request.subscribe({
      next: () => {
        this.busy = false;
        this.cancel();
        this.reload();
      },
      error: (err) => {
        this.busy = false;
        this.error = apiMessage(err, 'تعذر حفظ المدينة.');
      },
    });
  }

  askRemove(city: City, event: Event): void {
    event.stopPropagation();
    this.pendingId = city.id;
  }

  confirmRemove(city: City, event: Event): void {
    event.stopPropagation();
    this.citiesApi.remove(city.id).subscribe({
      next: () => {
        if (this.editingId === city.id) {
          this.cancel();
        }
        this.pendingId = '';
        this.reload();
      },
      error: (err) => {
        this.error = apiMessage(err, 'تعذر حذف المدينة.');
        this.pendingId = '';
      },
    });
  }

  private reload(): void {
    this.citiesApi.list().subscribe((cities) => {
      this.cities = cities;
    });
  }
}
