import { Component, OnInit } from '@angular/core';
import { Community } from '../../core/models';
import { CommunitiesService } from '../../core/services/communities.service';

@Component({
  selector: 'app-communities',
  templateUrl: './communities.component.html',
  styleUrls: ['./communities.component.scss'],
})
export class CommunitiesComponent implements OnInit {
  groups: Community[] = [];

  constructor(private readonly communitiesApi: CommunitiesService) {}

  ngOnInit(): void {
    this.communitiesApi.list().subscribe((groups) => {
      this.groups = groups;
    });
  }
}
